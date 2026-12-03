import { ChevronRight, Trash2 } from 'lucide-react';
import { uz } from '../i18n/uz';
import { scanThumbUrl } from '../lib/api';
import { CONFIDENCE_FLOOR } from '../lib/confidence';
import { formatWhen, isHealthy } from '../lib/format';
import type { Scan } from '../types';

export function HistoryRow({
  scan,
  onOpen,
  onDelete,
}: {
  scan: Scan;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const sure = scan.plant.confidence >= CONFIDENCE_FLOOR;
  const health = scan.health.predictions[0];

  return (
    <div className="flex items-center gap-3 rounded-3xl border border-ink-200/70 bg-paper p-3 shadow-soft dark:border-night-700 dark:bg-night-800">
      <button
        onClick={onOpen}
        className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-leaf-500/40"
      >
        {/* Fixed box + lazy loading: the row keeps its height before the image arrives. */}
        <span className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-ink-100 dark:bg-night-700">
          <img
            src={scanThumbUrl(scan.id)}
            alt={uz.historyThumbAlt}
            width={64}
            height={64}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        </span>

        <span className="min-w-0 flex-1">
          <span className="font-display block truncate text-lg font-semibold text-ink-900 dark:text-white">
            {sure ? scan.plant.commonName || scan.plant.scientificName : uz.unknownPlant}
          </span>
          {health && (
            <span
              data-chrome
              className="mt-0.5 block truncate text-sm text-ink-600 dark:text-ink-300"
            >
              <span
                aria-hidden="true"
                className={`mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle ${isHealthy(health.label) ? 'bg-leaf-500' : 'bg-tomato-500'}`}
              />
              {health.label} · {Math.round(health.confidence * 100)}%
            </span>
          )}
          <span
            data-chrome
            className="mt-0.5 block text-sm text-ink-500 dark:text-ink-400"
          >
            {formatWhen(scan.createdAt)}
          </span>
        </span>

        <ChevronRight
          className="h-5 w-5 shrink-0 text-ink-300 dark:text-ink-500"
          aria-hidden="true"
        />
      </button>

      <button
        onClick={onDelete}
        aria-label={uz.confirmDelete}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-ink-400 transition-colors hover:bg-tomato-50 hover:text-tomato-600 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-500/40 dark:hover:bg-tomato-500/15 dark:hover:text-tomato-300"
      >
        <Trash2 className="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  );
}
