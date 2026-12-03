import { useEffect, useState } from 'react';
import { Camera, ChevronRight, Images, MessageCircle, Sparkles } from 'lucide-react';
import { uz } from '../i18n/uz';
import { getScans, scanThumbUrl } from '../lib/api';
import { CONFIDENCE_FLOOR } from '../lib/confidence';
import type { Scan } from '../types';
import { Button } from './ui';

/** The home screen's opening card: one question, two ways to answer it. */
export function HomeHero({ onCamera, onGallery }: { onCamera: () => void; onGallery: () => void }) {
  return (
    <section className="relative overflow-hidden rounded-[32px] bg-leaf-800 p-6 text-paper shadow-lift dark:bg-leaf-900">
      {/* A large faint leaf in the corner; purely decorative. */}
      <svg
        aria-hidden="true"
        viewBox="0 0 120 120"
        className="pointer-events-none absolute -right-8 -top-6 h-44 w-44 text-leaf-600/40"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d="M20 100C20 50 55 18 108 14c-2 54-34 88-88 86z" />
        <path d="M20 100 80 42M44 76l-2-22M44 76l22 0M62 58l-1-18M62 58l18 0" />
      </svg>
      <div className="relative">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-leaf-700/80 px-3 py-1 text-base font-medium text-leaf-100">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          {uz.homeBadge}
        </span>
        <h1 className="mt-4 text-[2rem] font-semibold leading-tight">{uz.homeGreeting}</h1>
        <p className="mt-2 text-base leading-relaxed text-leaf-100">{uz.homeHint}</p>
        <div className="mt-6 space-y-3">
          <Button
            variant="accent"
            block
            className="min-h-[60px] text-lg"
            icon={<Camera className="h-6 w-6" />}
            onClick={onCamera}
          >
            {uz.scanCamera}
          </Button>
          <button
            onClick={onGallery}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-ink-100 px-5 text-base font-semibold text-ink-900 transition-colors hover:bg-ink-200 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 motion-safe:active:scale-[0.98]"
          >
            <Images className="h-5 w-5" aria-hidden="true" />
            {uz.scanGallery}
          </button>
        </div>
      </div>
    </section>
  );
}

/** The last few scans, so a returning farmer can pick up where they left off. */
export function RecentScans({
  reloadKey,
  onOpen,
  onSeeAll,
}: {
  reloadKey: number;
  onOpen: (scanId: string) => void;
  onSeeAll: () => void;
}) {
  const [scans, setScans] = useState<Scan[]>([]);

  useEffect(() => {
    let active = true;
    getScans(null, 3)
      .then((page) => active && setScans(page.scans))
      .catch(() => undefined); // The home screen works without history.
    return () => {
      active = false;
    };
  }, [reloadKey]);

  if (scans.length === 0) return null;

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-semibold text-ink-900 dark:text-white">{uz.homeRecent}</h2>
        <button
          onClick={onSeeAll}
          className="min-h-[44px] rounded-2xl px-3 text-base font-semibold text-leaf-700 hover:bg-leaf-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 dark:text-leaf-300 dark:hover:bg-night-700"
        >
          {uz.homeSeeAll}
        </button>
      </div>
      <ul className="space-y-2">
        {scans.map((scan) => {
          const sure = scan.plant.confidence >= CONFIDENCE_FLOOR;
          const health = scan.health.predictions[0];
          const sick = health && health.label !== uz.healthy;
          return (
            <li key={scan.id}>
              <button
                onClick={() => onOpen(scan.id)}
                className="flex w-full items-center gap-3 rounded-3xl border border-ink-200/70 bg-paper p-2.5 text-left shadow-soft transition-colors hover:border-leaf-300 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 dark:border-night-700 dark:bg-night-800"
              >
                <img
                  src={scanThumbUrl(scan.id)}
                  alt={uz.historyThumbAlt}
                  width={56}
                  height={56}
                  loading="lazy"
                  className="h-14 w-14 shrink-0 rounded-2xl bg-ink-100 object-cover dark:bg-night-700"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-semibold text-ink-900 dark:text-white">
                    {sure ? scan.plant.commonName || scan.plant.scientificName : uz.unknownPlant}
                  </span>
                  {health && (
                    <span className="mt-1 flex items-center gap-1.5 truncate text-base text-ink-600 dark:text-ink-300">
                      <span
                        aria-hidden="true"
                        className={`h-2.5 w-2.5 shrink-0 rounded-full ${sick ? 'bg-tomato-500' : 'bg-leaf-500'}`}
                      />
                      {health.label}
                    </span>
                  )}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-ink-400" aria-hidden="true" />
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** A nudge towards the chat tab for questions that are not about a photo. */
export function AskCard({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      className="flex w-full items-center gap-4 rounded-3xl border border-tomato-200 bg-tomato-50 p-4 text-left transition-colors hover:bg-tomato-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 dark:border-tomato-500/30 dark:bg-tomato-500/10 dark:hover:bg-tomato-500/15"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-tomato-600 text-paper">
        <MessageCircle className="h-6 w-6" aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold text-tomato-800 dark:text-tomato-200">
          {uz.homeAskTitle}
        </span>
        <span className="block text-base text-tomato-800/90 dark:text-tomato-200/90">{uz.homeAskText}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-tomato-700 dark:text-tomato-300" aria-hidden="true" />
    </button>
  );
}
