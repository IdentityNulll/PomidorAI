import { useEffect } from 'react';
import { X } from 'lucide-react';
import { uz } from '../i18n/uz';
import { ChatPanel } from './ChatPanel';

export const SCAN_SUGGESTIONS = [
  uz.chatSuggestScan1,
  uz.chatSuggestScan2,
  uz.chatSuggestScan3,
  uz.chatSuggestScan4,
];

/** Full-screen conversation about one scan, opened from its result. */
export function ChatSheet({
  scanId,
  plantName,
  onClose,
}: {
  scanId: string;
  plantName: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={uz.chatTitle}
      className="fixed inset-0 z-[60] flex h-[100dvh] flex-col bg-ink-50 dark:bg-night-900"
    >
      <header className="flex items-center justify-between gap-3 border-b border-ink-200/70 bg-paper px-4 py-3 dark:border-night-700 dark:bg-night-800">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold text-ink-900 dark:text-white">
            {uz.chatTitle}
          </h2>
          {plantName && (
            <p className="truncate text-base text-ink-500 dark:text-ink-400">{plantName}</p>
          )}
        </div>
        <button
          onClick={onClose}
          aria-label={uz.chatClose}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-ink-600 transition-colors hover:bg-ink-100 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 dark:text-ink-300 dark:hover:bg-night-700"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      <ChatPanel
        scanId={scanId}
        intro={{ title: uz.chatAboutScan, text: uz.chatAboutScanHint }}
        suggestions={SCAN_SUGGESTIONS}
      />
    </div>
  );
}
