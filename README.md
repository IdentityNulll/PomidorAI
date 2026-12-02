# PomidorAI

Mobile-first web app for identifying crops and garden plants from a photo and
flagging whether they look diseased. Built for farmers and gardeners in
Uzbekistan; the entire UI is in Uzbek (Latin script).

Identification and disease detection run on **real models, locally on CPU** —
no GPU, no external API, nothing leaves the machine. Read
[How the analysis works](#how-the-analysis-works) before trusting it: the
accuracy limits are real and specific.

---

## Stack

| Layer    | Choice                                                                   |
| -------- | ------------------------------------------------------------------------ |
| Backend  | Python, FastAPI, SQLite (SQLAlchemy), Pillow                             |
| Vision   | PyTorch (CPU) + timm + transformers: PlantNet for species (7806), PlantVillage ViT for disease, CLIP for gating |
| Chat     | A small language model (gemma3:4b) served by [Ollama](https://ollama.com) on the same machine |
| Frontend | React 18 + Vite + TypeScript, Tailwind CSS, lucide-react, self-hosted Inter + Fraunces |
| Tests    | pytest (backend), Playwright (mobile UI)                                 |

Everything runs locally and offline. There are no external API calls and no CDN
assets — the Inter and Fraunces fonts ship from `@fontsource` and is bundled at build time.
The model weights are downloaded once, then cached; after that you can set
`HF_HUB_OFFLINE=1` and the app still works.

## Requirements

- Python 3.10+
- Node.js 18+
- ~1 GB disk for the model weights, ~2 GB RAM while running
- No GPU, and no training step: all three models are pretrained
- For the chat assistant (optional): [Ollama](https://ollama.com) and ~3.5 GB
  more disk, ~4 GB more RAM. Without it everything else works and the chat
  tab says, in Uzbek, that the assistant is off.

## Running

### Development

```bash
./dev.sh
```

FastAPI runs on `:8000` with reload; Vite runs on `:5173` and proxies `/api` to
it. **Open <http://localhost:5173>.** The script creates `backend/venv` and
installs dependencies on first run.

### Production

```bash
./start.sh
```

Builds the frontend into `backend/static/` and serves the API *and* the site
from a single FastAPI process on `0.0.0.0:8000`. The script prints your LAN IP
so a phone on the same Wi-Fi can open `http://<your-ip>:8000`.

### Tests

```bash
cd backend && ./venv/bin/python -m pytest
```

The default suite stubs the models so it runs in about a second. To exercise
the real weights:

```bash
cd backend && POMIDORAI_MODEL_TESTS=1 ./venv/bin/python -m pytest tests/test_models.py
```

```bash
cd frontend && npm run build && npm run lint
```

```bash
# Mobile UI tests - needs the production server running (./start.sh)
cd frontend && npx playwright test
```

Playwright covers iPhone 13 and Pixel 7 profiles: the full scan → result →
history → detail → delete flow, low-confidence / error / offline / empty
states, and assertions that nothing scrolls horizontally, every tap target is
at least 44×44 px, and content text is at least 16 px. Screenshots land in
`frontend/screenshots/`.

> Both profiles currently run on Chromium. Playwright's WebKit build needs
> system packages this machine lacks; install them with
> `sudo npx playwright install-deps` and drop the `defaultBrowserType` override
> in `playwright.config.ts` to test the real iOS engine.

## Demo on other people's phones

```bash
./demo.sh
```

Starts the backend if it is not already up, opens a public HTTPS tunnel,
verifies the public URL actually answers, and writes a QR card to
`~/Documents/pomidorai-qr/pomidorai-qr.png`. Anyone can scan it from any
phone on any network, mobile data included. Ctrl+C stops whatever the script
started.

Needs `cloudflared` once:

```bash
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 \
  -o ~/.local/bin/cloudflared && chmod +x ~/.local/bin/cloudflared
```

The tunnel fronts the **whole app** - FastAPI already serves the frontend and
the API on one port - so this needs none of the CORS or cross-site cookie
setup the Netlify split below requires. Plain `./start.sh` underneath.

Measured through a tunnel: a full scan round-trips in about 2.6 s.

**The URL is random and dies with the tunnel**, so generate the QR on the day
rather than in advance. Your machine is reachable from the internet, with no
authentication on the API, for as long as the script runs - fine for a demo,
not for leaving on.

## Netlify frontend + backend on your own machine

The default deployment is one process on one port (`./start.sh`). The split
setup puts the UI on Netlify and keeps the API and the ~1 GB of models on a
machine you control. Netlify cannot host the backend: it needs a long-running
Python process and a gigabyte of weights, which serverless functions do not
provide.

Three things have to be true, and none of them are optional:

1. **The API must be reachable over HTTPS.** A page served from
   `https://*.netlify.app` cannot call `http://192.168.1.15:8000` - browsers
   block mixed content outright.
2. **Your machine must be reachable from the internet.** A LAN address only
   works on your own Wi-Fi.
3. **The session cookie must be cross-site.** `SameSite=Lax` is simply not
   sent to a different site, so every scan would start a new session.

### 1. Expose the backend over HTTPS

A tunnel handles (1) and (2) together. Cloudflare Tunnel is free and needs no
account for a quick trial:

```bash
./start.sh                      # terminal 1
cloudflared tunnel --url http://localhost:8000   # terminal 2
```

It prints a public `https://<random>.trycloudflare.com` URL. Note it.

> The quick-trial URL changes every restart. For something stable, set up a
> named tunnel on a domain you own.

### 2. Restart the backend in cross-site mode

```bash
POMIDORAI_CROSS_SITE=1 \
POMIDORAI_ALLOWED_ORIGINS=https://your-site.netlify.app \
./start.sh
```

- `POMIDORAI_CROSS_SITE=1` switches the cookie to `SameSite=None; Secure`.
- `POMIDORAI_ALLOWED_ORIGINS` is an exact-match CORS allowlist. Never `*`:
  with credentials enabled that would let any website on the internet drive
  your API using the visitor's session cookie.

Both default to off, so a normal single-origin deployment stays locked down.

### 3. Point Netlify at the tunnel

Set this in **Site configuration → Environment variables**, then redeploy:

```
VITE_API_BASE = https://<your-tunnel>.trycloudflare.com
```

No trailing slash, no `/api` - the frontend appends that. The value is baked
in at build time, so changing it requires a new deploy.

`netlify.toml` already pins the base directory, build command and SPA
redirect, so connecting the repo needs no further configuration.

### What this setup costs you

- **The site only works while your PC is on**, awake, and running both
  `start.sh` and the tunnel. Visitors otherwise get the offline message.
- **Your machine is exposed to the internet** for as long as the tunnel runs.
  The API has no authentication - anyone with the URL can upload images and
  consume your CPU.
- **Scans are slow over a tunnel**: every upload crosses the public internet
  twice, on top of ~0.5 s of inference.
- Anyone sharing the link shares your scan history scoping only by cookie.

For a demo this is fine. For anything beyond that, put the backend on a small
always-on server instead.

## The chat assistant

Every result has an **AI bilan suhbat** button, and the **Suhbat** tab takes
general questions. Answers come from a 4-billion-parameter language model
running on this computer through Ollama - no external AI service, and no
question leaves the machine.

```bash
# once: install Ollama (https://ollama.com/download), then
ollama pull gemma3:4b
```

Ollama runs as a background service; the backend finds it at
`http://127.0.0.1:11434`. Override with `POMIDORAI_OLLAMA_URL`, and pick a
different model with `POMIDORAI_LLM_MODEL` (tested: `qwen3:4b` spends minutes "thinking" in English on a CPU - gemma3:4b is the one to use).

**What the model is told.** Each conversation about a scan starts with a
system prompt (`backend/app/assistant.py`) that carries the scan - plant,
confidence, photo type, the top disease guesses - plus the checked Uzbek text
from `plants.json` and the disease library, so the model repeats reviewed
facts instead of inventing its own. The rules: always answer in Uzbek (Latin),
in simple words, briefly; the scan can be wrong; **never name a pesticide,
chemical or dose** - send the farmer to an agronomist instead; stay on plants.

**Honest limits.** A 4B model on a laptop CPU takes about 5-15 s before the
first word and 15-30 s for a full answer; replies stream in as they are
written. Its Uzbek is understandable but not polished - expect the odd wrong
word or suffix. It can still be wrong about plants: the disclaimer under the
input says so. Answer quality is checked by hand with
`backend/scripts/chat_eval.py [model]`, which also flags chemical names.

Conversations about a scan are saved with it (same session rules, deleted with
the scan). Questions in the Suhbat tab are not stored on the server.

## How sessions work

There are no accounts. On the first `POST /api/analyze`, the server mints a
random session id and returns it in a cookie:

- name `pomidorai_session`, **httpOnly**, `SameSite=Lax`, `Max-Age` 2 years
- the value is **signed** with `itsdangerous`, so a client cannot forge or
  guess another session's id — a tampered cookie is treated as no cookie

Every scan row stores this session id. Listing, reading, image access and
deletion all filter on it, so one device can never see or delete another's
scans. History is capped at **200 scans per session**; older ones are deleted
along with their files.

The signing secret comes from `$POMIDORAI_SECRET`, or is generated once and
stored in `backend/data/secret.key` (mode 600). **Set `POMIDORAI_SECRET`
explicitly in production** — losing the key invalidates every existing session.

## Privacy and upload safety

- The client's declared MIME type and filename are never trusted; the format is
  taken from the decoded pixel data and must be JPEG, PNG or WebP.
- Max upload 8 MB; images are re-encoded to JPEG with the longest side ≤1280 px.
- Re-encoding **strips EXIF**, which on phone photos routinely contains GPS
  coordinates. There is a test asserting the stored files carry no EXIF.
- File reads are resolved against `backend/data/uploads/` and refuse anything
  outside it.

## How the analysis works

All analysis goes through one function - `analyze(image_path)` in
**`backend/app/analyzer.py`** - which is the only thing `main.py` calls. The
models live in `backend/app/vision/`. Everything runs locally on CPU.

| Model | Source | Job |
| ----- | ------ | --- |
| Crop prompts (CLIP) | `laion/CLIP-ViT-B-32-laion2B-s34B-b79K` | the **22 curated crops**, from any view - growing plant, leaf, or harvested hosil |
| PlantNet mobilenetv4 | `PlantNet/mobilenetv4-conv-s-plantclef2024` (Apache-2.0) | the other **7806 species**, and a second opinion on the 22 |
| PlantVillage ViT | `kimcomehome/plantvillage-vit-leaf-disease` | disease, for 14 crops, on leaf close-ups |
| CLIP gates | same CLIP | "is this a plant at all", "is this a close-up leaf", and which view to show the user |

No training step. All are pretrained and downloaded once
(`backend/scripts/fetch_models.py`), then run offline.

### People photograph the hosil, not just the leaf

That one fact drove the design. A farmer points the camera at whatever is in
front of them: the bush, a single leaf, or a crate of produce. Measured on
seven photos of harvested produce:

| | PlantNet alone | crop prompts | combined (shipped) |
| --- | --- | --- | --- |
| harvested produce | **0/7** | 7/7 | **7/7** |

PlantNet is trained on PlantCLEF - wild flora rooted in the ground. On a
crate of grapes it answered *Lemna gibba* (duckweed); on a heap of potatoes,
*Salvinia molesta* (an aquatic fern). It is also weak on cultivated
vegetables, which PlantCLEF under-represents.

So every curated crop gets **one class covering all three views**. The answer
never depends on guessing the view first. An earlier attempt did route on the
view, and a pepper bush misread as "hosil" came back as quince at 0.68.

The two models are then **combined, not switched between**, because each is
confidently wrong where the other is right:

- crop prompts win on produce and cultivated vegetables,
- PlantNet wins on wild and ornamental species - it correctly called a beet
  leaf *Beta vulgaris* where the prompts said potato,
- when they agree, confidence is boosted,
- when the prompts abstain (`__other__`), PlantNet takes over.

Two CLIP gates still guard the edges: **plantness** (no plant in frame → say
nothing, since PlantNet names a species for a photo of a car) and
**leafiness** (not a close-up leaf → cap any disease claim as unsure).

The detected view - **Hosil / O'simlik / Barg** - is shown as a badge on the
result, so the user can see what the app read the photo as.

### What the user sees, in three tiers

The species model knows 7806 plants; we do not have Uzbek agronomy advice for
all of them, and will not invent it.

1. **Curated crop** (19 in `data/plants.json`) - full Uzbek card: water,
   sun, soil, season, diseases, care tips.
2. **Known to Wikidata** (241 species) - correct Uzbek name, falling back to
   the genus's name, plus a short description where one exists. No advice.
3. **Neither** - the scientific name alone.

Uzbek names come from Wikidata (CC0), fetched once by
`backend/scripts/fetch_uz_names.py` into `app/vision/data/uz_species.json`
so runtime stays offline.

### Confidence is calibrated, and the threshold is measured

With 7806 classes the probability mass is spread far thinner than with the
old 8-class model - a top-1 of 0.42 is about 3000x above chance. Measured on
1143 labelled photos:

| threshold | names a plant | of those, correct |
| --------- | ------------- | ----------------- |
| 0.50      | 20%           | 75%               |
| **0.30**  | **33%**       | **67%**           |
| 0.20      | 45%           | 61%               |

0.50 was inherited from the 8-class model and left this one mute on photos
where it knew the answer. The app uses **0.30**
(`backend/app/vision/thresholds.py`, mirrored in
`frontend/src/lib/confidence.ts`). The percentage is always shown next to the
name, and the disclaimer is permanent.

### Measured on real photos

Two labelled sets, scored by `backend/scripts/evaluate.py`:

- **20 garden photos** taken on the owner's phone in November and labelled by
  them (`backend/tests/data/garden_truth.json`). The photos themselves are
  personal and not in the repo.
- **7 photos of harvested produce** from Wikimedia Commons.

| | 8-crop model | PlantNet only | shipped |
| --- | --- | --- | --- |
| garden photos | ~2/20 | 10/20 | **15/20** |
| harvested produce | - | **0/7** | **7/7** |
| total | - | 10/27 | **22/27 (81%)** |

Correct: Behi (quince, 6 photos), Kashnich (coriander), Lavlagi (beet),
Xrizantema, Atirgul (rose), Shivit (dill), and every produce photo.

**The five failures are all the same two confusions**, and both are real
limits rather than untuned prompts:

| photos | truth | answer | why |
| ------ | ----- | ------ | --- |
| 1, 2, 5 | pepper | tomato / quince | same family, similar leaves, green fruit |
| 11, 13 | peach | quince | bare autumn branches; PlantNet gets the genus (*Prunus*) but at 0.08-0.15, too weak to win |

Two fixes were tried and **rejected because they scored worse**: botanical
leaf-shape descriptors (21/27, and it broke a photo that had been right),
and gating on the top-1-to-top-2 margin - wrong answers turn out to have
*large* margins (pepper→tomato wins by 0.53), so the margin carries no
signal about correctness here.

`backend/tests/test_models.py` asserts a floor of 14/20 on this set, so a
prompt change that quietly regresses it fails the suite. Re-score with:

```bash
python backend/scripts/evaluate.py --garden <dir> --produce <dir>
```

### It learns from corrections

The result card has a **"Noto'g'rimi? To'g'rilash"** button. Pick the right
crop and the app stores the photo's CLIP embedding with that label. Every
later scan is compared against that memory first, and a close enough match
wins over both models.

Nearest-neighbour rather than a training run, because it works from the
*first* correction, takes effect immediately with no retraining or redeploy,
and cannot damage crops that already work since it only fires above a
similarity threshold.

Measured on the labelled garden set:

| | score |
| --- | --- |
| no corrections | 15/20 |
| after 4 corrections (3 pepper, 2 peach photos) | **20/20** |

One correction on a pepper photo also fixed a second, near-identical pepper
photo that was never corrected.

**The threshold is set by measurement, and the first attempt was wrong.** At
0.80 similarity, correcting two peach photos silently relabelled five quince
photos from the same autumn garden - at up to 0.95 confidence. Fixed five,
broke five, net zero, and spread confident errors. Measured separation:

| | similarity |
| --- | --- |
| same plant | min 0.999 |
| different plant (quince vs a peach correction) | max 0.901 |

So the threshold is **0.92**, plus a requirement that the best match beats
the best *differently labelled* match by 0.02. Corrections are biased hard
towards precision: one that fails to fire is a missed improvement, while one
that leaks spreads exactly the kind of confident wrong answer this feature
exists to remove. Both failure modes have regression tests.

Corrections are shared across sessions on purpose - knowledge about plants,
not personal data - and the stored vector cannot be turned back into a
photo. `POST /api/scans/{id}/correct {"plantId": "..."}`.

### What a diagnosis tells the farmer

A label and a percentage are not advice. Every prediction now carries its
entry from `backend/app/data/diseases.json`:

| field | question it answers |
| ----- | ------------------- |
| `whatIsIt` | what is this thing |
| `signs` | how do I recognise it on my plant |
| `whyItHappens` | why did it show up |
| `whatToDo` | what do I do today |
| `prevent` | how do I avoid it next year |

26 entries, covering every disease the model can name plus the common
problems listed on each crop card. Up to **five** candidates are returned
instead of three - on tomato the model has ten classes, and the fourth
description is often the one a farmer recognises.

**The advice is deliberately chemical-free.** It sticks to cultural practice
- cut this, clear that, water differently, rotate next year - and defers
spray choice to an agronomist, who can judge the crop, the dose and local
rules. A test asserts no product names or doses appear anywhere in the
library, because wrong pesticide advice is worse than none.

### Language

The plant and disease text is written for a farmer, not a botanist: short
sentences, everyday words, no Latin in the prose. Tests enforce the two
things that actually made the old text hard to read - a scientific name
buried mid-sentence, and sentences over 160 characters.

Compare the old tomato card with the new one:

> *before* — "Pomidor - O'zbekistonda eng ko'p ekiladigan sabzavotlardan
> biri. Issiqni yaxshi ko'radi va ochiq dalada ham, issiqxonada ham o'sadi."

> *after* — "Pomidor - bog'da eng ko'p ekiladigan sabzavot. Issiqni va
> quyoshni yaxshi ko'radi. Sovuqqa umuman chidamaydi, shuning uchun sovuq
> o'tgandan keyin ekiladi."

### What it still cannot do

- **Confident answers are now the norm, so wrong ones are louder.** The app
  names a plant in 23 of 24 photos. Where it is wrong it is wrong with
  conviction - the permanent disclaimer matters more than ever.
- **The model can only ever name 19 distinct diseases**, and most crops have
  one to three. Richer text does not widen what it can *detect*. A 50-class
  model exists that adds wheat and rice, but swapping it needs the same
  measured validation the current one got.
- **Only the 22 curated crops are recognised from produce**, and only those
  can be chosen when correcting. A crate of something else should come back
  unnamed rather than forced into the nearest crop.
- **Corrections only generalise to similar photos.** A correction made on a
  close-up will not fix a distant shot of the same plant; that needs its own
  correction.
- **Disease only for 14 crops** (tomato, potato, apple, grape, pepper, maize,
  cherry, peach, strawberry, squash, orange, soybean, blueberry, raspberry)
  and only on **close-up single-leaf photos**. Everything else is reported as
  unsure by design.
- **Only 19 plants have Uzbek growing advice**, and 241 of 7806 have an Uzbek
  name at all. The rest show a Latin binomial.
- PlantVillage models degrade on real field photography versus their training
  set. Treat output as a prompt to look closer - which is what the permanent
  disclaimer says.

### A bigger disease model, evaluated and rejected

`ripro805/krishidrishti-plant-disease` has 50 classes instead of 38, adding
wheat (Septoria, Stripe Rust) and rice. Wheat is one of the eight core crops
and currently has no disease detection at all, so it looked worth having.
It was tested and **not adopted**. Recording why, so the work is not redone.

**It collapses on the crops that already work.** Top-1 crop identification
over 100 real photos from `data/dataset/`:

| crop | current (PlantVillage ViT) | candidate (50-class) |
| ---- | -------------------------- | -------------------- |
| tomato | **84%** | 4% |
| grape | **32%** | 4% |
| apple | 4% | 0% |
| potato | 0% | 0% |

Both models are being shown the same out-of-distribution photos - whole
plants and fruit rather than the isolated leaves they trained on - so this
is a fair comparison. The current model degrades; the candidate collapses.

**And it fails at the thing it was wanted for.** On a real photo of wheat
leaf rust it answered *Corn Cercospora leaf spot* at 0.34, with
*Wheat_Stripe_Rust* third at 0.11. Across 20 real wheat photos it recognised
wheat as wheat in only 10. Wheat and maize are both grasses, so the
confusion is understandable - but it is still the failure case.

On isolated-leaf photos it was genuinely mixed, not bad: it fixed potato
late blight (0.97, where the current model says *tomato* late blight) and
grape black rot, but weakened a correct tomato late blight call from 0.97 to
0.28.

Three further reasons for caution: the repo declares **no license**; the
author's README states their 98.9% figure comes from "validation (also used
for checkpoint selection and early stopping - NOT a test set)"; and the
wheat classes were trained on roughly 345 images total, with a reported
`Wheat_Healthy` recall of **0.60** - it would call four healthy wheat fields
in ten diseased.

Wheat disease detection is still worth having. It needs a model trained
properly for it, or a few hundred labelled wheat photos and a head of our
own - not this swap.

### Swapping in different models

The seam is unchanged. `analyze()` takes an absolute path to a normalised
JPEG (RGB, <=1280 px, EXIF stripped) and returns:

```python
{
  "plant":  {"id": str, "commonName": str, "scientificName": str, "confidence": float},
  "health": {"predictions": [{"label": str, "confidence": float}]},   # up to 3
  "info": {
    "description": str, "howItGrows": str, "water": str, "sunlight": str,
    "soil": str, "season": str,
    "commonDiseases": [str], "careTips": [str],
  },
}
```

- Confidences must be **calibrated probabilities in 0.0-1.0**, not logits.
- `commonName` may be empty; the UI then shows `scientificName` as the heading.
- `plant.id` matches `plants.json` when curated, `"wild"` for an uncurated
  species, `"unknown"` when the photo is not a plant.
- Override the checkpoints with `POMIDORAI_SPECIES_MODEL`,
  `POMIDORAI_DISEASE_MODEL`, `POMIDORAI_CLIP_MODEL`.
- Inference runs in a threadpool so it does not block the event loop.

### Placeholder content

`backend/app/data/plants.json` (19 crops) and the Uzbek disease names in
`backend/app/vision/labels.py` are **machine-written and have not been
reviewed by an agronomist.** Verify before the app gives real advice - see
`backend/app/data/README.md`. The Wikidata names are CC0 community data and
carry the same caveat.

## API

All endpoints are under `/api`. Identity comes from the session cookie
described above; it is set automatically by the first `POST /api/analyze`.

### `GET /api/health`

```json
{ "status": "ok" }
```

### `POST /api/analyze`

`multipart/form-data` with one field, `image`.

Validates and normalises the upload, runs the analyzer, stores the scan, and
returns the full record. Sets the session cookie if the caller has none.

- `200` — a `ScanDetail` (see below)
- `400` — not a decodable JPEG/PNG/WebP
- `413` — larger than 8 MB
- `422` — no `image` field

### `GET /api/scans?cursor=&limit=`

Paginated list, newest first. `limit` defaults to 20 and is clamped to 50.
Pass the returned `cursor` back to get the next page; `cursor` is `null` on the
last page. Returns `{"scans": [], "cursor": null}` when there is no session.

```json
{
  "scans": [
    {
      "id": "…",
      "plant": { "id": "tomato", "commonName": "Pomidor",
                 "scientificName": "Solanum lycopersicum", "confidence": 0.93 },
      "health": { "predictions": [{ "label": "Sog'lom", "confidence": 0.81 }] },
      "createdAt": "2026-11-20T14:49:02"
    }
  ],
  "cursor": "eyJ…"
}
```

### `GET /api/scans/{id}`

One scan including the `info` card. `404` if it does not exist **or** belongs to
another session.

```json
{
  "id": "…",
  "plant": { "...": "as above" },
  "health": { "...": "as above" },
  "info": {
    "description": "…", "howItGrows": "…", "water": "…", "sunlight": "…",
    "soil": "…", "season": "…",
    "commonDiseases": ["Fitoftoroz"], "careTips": ["…"]
  },
  "createdAt": "2026-11-20T14:49:02"
}
```

### `GET /api/scans/{id}/image` · `GET /api/scans/{id}/thumb`

The stored JPEG (≤1280 px) and its thumbnail (≤320 px). Served only to the
owning session; `404` otherwise.

### `DELETE /api/scans/{id}` · `DELETE /api/scans`

Delete one scan, or every scan for the session. Removes the database rows and
the files on disk. Both return `{"status": "deleted"}`.

### `GET /api/chat/status`

`{"available": true, "model": "gemma3:4b"}` - whether Ollama is up with the model pulled.

### `GET /api/scans/{id}/chat` · `POST /api/scans/{id}/chat`

The saved conversation about a scan (`[{"role", "content"}]`), and a new
question `{"message": "..."}`. The answer streams back as plain UTF-8 text.

### `POST /api/chat`

General question with no scan: `{"messages": [{"role": "user"|"assistant", "content"}]}`,
last one from the user, at most 40. Streams plain text. Nothing is stored.

Timestamps are naive UTC ISO-8601.

## Project layout

```
pomidorAI/
├── dev.sh                     # backend reload + Vite dev server
├── start.sh                   # build frontend, serve everything on :8000
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py            # routes
│   │   ├── analyzer.py        # THE SEAM - routing between the two models
│   │   ├── vision/            # the models themselves
│   │   │   ├── crops.py       # the 22 curated crops, any view + view badge
│   │   │   ├── memory.py      # learning from user corrections
│   │   │   ├── guide.py       # the disease library lookup
│   │   │   ├── plantnet.py    # species: 7806 plants
│   │   │   ├── gates.py       # CLIP: is-a-plant / is-a-leaf
│   │   │   ├── disease.py     # PlantVillage ViT + weak CLIP fallback
│   │   │   ├── names.py       # scientific name -> Uzbek, three tiers
│   │   │   ├── thresholds.py  # the measured confidence floor
│   │   │   ├── models.py      # lazy, cached CLIP + disease loading
│   │   │   ├── labels.py      # prompts, English -> Uzbek disease names
│   │   │   └── data/          # uz_species.json (Wikidata, CC0)
│   │   ├── images.py          # upload validation, resize, EXIF strip
│   │   ├── session.py         # signed anonymous session cookie
│   │   ├── db.py              # SQLAlchemy engine + Scan model
│   │   ├── models.py          # Pydantic schemas
│   │   └── data/
│   │       ├── plants.json    # placeholder content - needs agronomist review
│   │       └── README.md
│   ├── scripts/               # fetch_models.py, fetch_uz_names.py, evaluate.py
├── demo.sh                    # backend + public tunnel + QR code
├── netlify.toml               # frontend-only deploy; see the Netlify section
│   ├── tests/
│   └── data/                  # gitignored: uploads/, pomidorai.db, secret.key
└── frontend/
    ├── index.html
    ├── public/                # manifest, service worker, icons
    ├── e2e/                   # Playwright mobile tests
    └── src/
        ├── App.tsx
        ├── types.ts           # mirrors the Pydantic models
        ├── i18n/uz.ts         # every UI string, in one file
        ├── lib/               # api.ts, image.ts (decode/rotate/resize)
        ├── hooks/
        └── components/
```

## PWA

`public/manifest.webmanifest` plus a minimal service worker (`public/sw.js`)
make the app installable to the home screen and let the shell load offline.
`/api` is never cached — scanning needs the server, so the UI shows an Uzbek
offline message instead of failing silently.
