"""Download training photos for the 22 curated crops from Wikimedia Commons.

Commons images are CC-licensed or public domain. A few hundred per crop is
plenty: what gets trained on top of these is a linear head over frozen CLIP
features, not a network learning vision from scratch.

    python backend/scripts/fetch_dataset.py --per-class 180

Every crop is searched across THREE views - the growing plant, a leaf
close-up, and the harvested hosil - because the app has to answer all three
and a set made only of pretty fruit photos teaches the wrong thing.

Images land in backend/data/dataset/<crop>/ (gitignored). Re-running skips
what is already there, so an interrupted run can simply be repeated.
Commons rate-limits aggressively; the pacing here is deliberate.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "dataset"
API = "https://commons.wikimedia.org/w/api.php"
UA = "PomidorAI-dev/1.0 (local model training; contact: local user)"

# Scanned books and herbarium sheets are not phone photos; training on them
# teaches the model about paper.
SKIP_TITLE = ("diseases of", "bulletin", "report", "herbarium", "plate",
              "illustration", "drawing", "engraving", "botanical")

# crop id -> (plant view, leaf view, harvest view) search terms
CROPS: dict[str, tuple[str, str, str]] = {
    "tomato": ("tomato plant growing", "tomato plant leaves", "ripe tomatoes harvested"),
    "potato": ("potato plant field", "potato plant leaves", "harvested potatoes"),
    "pepper": ("pepper plant capsicum growing", "pepper plant leaves", "bell peppers harvested"),
    "cucumber": ("cucumber plant growing", "cucumber plant leaves", "fresh cucumbers"),
    "beet": ("beetroot plant growing", "beet leaves plant", "harvested beetroot"),
    "carrot": ("carrot plants growing", "carrot leaves tops", "harvested carrots"),
    "onion": ("onion plants growing field", "onion green tops", "onion bulbs harvest"),
    "maize": ("maize plant field", "maize leaves plant", "corn cobs harvested"),
    "wheat": ("wheat field crop", "wheat plant leaves", "wheat grain"),
    "cotton": ("cotton plant field", "cotton plant leaves", "harvested raw cotton"),
    "apple": ("apple tree orchard", "apple tree leaves", "apples harvested basket"),
    "quince": ("quince tree", "quince tree leaves", "quince fruit harvested"),
    "pomegranate": ("pomegranate tree", "pomegranate leaves", "pomegranate fruit"),
    "apricot": ("apricot tree", "apricot tree leaves", "apricots harvested"),
    "cherry": ("cherry tree orchard", "cherry tree leaves", "cherries harvested"),
    "peach": ("peach tree orchard", "peach tree leaves", "peaches harvested"),
    "grape": ("grape vine vineyard", "grape vine leaves", "harvested grapes crate"),
    "strawberry": ("strawberry plant growing", "strawberry plant leaves", "strawberries picked"),
    "coriander": ("coriander plant growing", "coriander leaves", "fresh coriander bunch"),
    "dill": ("dill plant growing", "dill leaves foliage", "fresh dill bunch"),
    "rose": ("rose bush garden", "rose plant leaves", "cut roses bouquet"),
    "chrysanthemum": ("chrysanthemum plant", "chrysanthemum leaves", "cut chrysanthemum flowers"),
}

# Negatives. Includes other plants and crops on purpose: the model must
# reject "a plant that is not one of ours", not merely reject cats.
NEGATIVES = [
    "sunflower plant", "cabbage plant", "lettuce growing", "bean plants",
    "pumpkin plant", "watermelon plant", "eggplant plant", "spinach leaves",
    "oak tree", "pine tree", "maple leaves", "grass lawn", "moss",
    "wildflower meadow", "houseplant pot", "cactus", "fern",
    "domestic cat", "dog", "car", "office building", "cooked meal plate",
    "person portrait", "soil ground", "stone wall",
]


def api_get(params: dict) -> dict:
    url = f"{API}?{urllib.parse.urlencode({**params, 'format': 'json'})}"
    request = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(request, timeout=90) as response:
        return json.load(response)


def search(term: str, limit: int, attempt: int = 0) -> list[str]:
    """Thumbnail URLs for photos matching a term."""
    try:
        data = api_get({
            "action": "query", "generator": "search", "gsrnamespace": 6,
            "gsrlimit": min(limit, 120), "gsrsearch": term,
            "prop": "imageinfo", "iiprop": "url|mime", "iiurlwidth": 512,
        })
    except Exception as exc:
        if attempt < 3:
            time.sleep(20 * (attempt + 1))
            return search(term, limit, attempt + 1)
        print(f"    search failed for {term!r}: {exc}")
        return []

    urls = []
    for page in data.get("query", {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        title = page.get("title", "").lower()
        if any(word in title for word in SKIP_TITLE):
            continue
        if info.get("mime") in {"image/jpeg", "image/png"} and info.get("thumburl"):
            urls.append(info["thumburl"])
    return urls


def download(url: str, target_dir: Path) -> bool:
    path = target_dir / (hashlib.sha1(url.encode()).hexdigest()[:16] + ".jpg")
    if path.exists():
        return False
    try:
        request = urllib.request.Request(url, headers={"User-Agent": UA})
        with urllib.request.urlopen(request, timeout=90) as response:
            payload = response.read()
        if len(payload) < 2000:  # placeholder or error page
            return False
        path.write_bytes(payload)
        return True
    except Exception:
        return False


def collect(label: str, terms: list[str], target: int, workers: int, pause: float) -> None:
    target_dir = OUT / label
    target_dir.mkdir(parents=True, exist_ok=True)
    existing = len(list(target_dir.glob("*.jpg")))
    if existing >= target:
        print(f"{label}: already {existing}, skipping")
        return

    per_term = max(12, target // len(terms) + 15)
    urls: list[str] = []
    for term in terms:
        urls.extend(search(term, per_term))
        time.sleep(pause)

    seen: set[str] = set()
    unique = [u for u in urls if not (u in seen or seen.add(u))]
    need = target - existing

    with ThreadPoolExecutor(max_workers=workers) as pool:
        got = sum(pool.map(lambda u: download(u, target_dir), unique[: need * 2]))

    print(f"{label}: +{got} (now {len(list(target_dir.glob('*.jpg')))})", flush=True)
    time.sleep(pause)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--per-class", type=int, default=180)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--pause", type=float, default=2.5,
                        help="seconds between Commons searches; raise if rate-limited")
    args = parser.parse_args()

    for crop, views in CROPS.items():
        collect(crop, list(views), args.per_class, args.workers, args.pause)

    # Negatives get more, because "not one of ours" is a far broader class.
    collect("__not_a_crop__", NEGATIVES, args.per_class * 2, args.workers, args.pause)

    total = len(list(OUT.rglob("*.jpg")))
    print(f"\n{total} images in {OUT}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
