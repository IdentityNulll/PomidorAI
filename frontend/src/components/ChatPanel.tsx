import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Leaf, PlugZap } from 'lucide-react';
import { uz } from '../i18n/uz';
import { askAboutScan, askFree, getChatStatus, getScanChat, type ChatMessage } from '../lib/chat';
import { ChatText } from './ChatText';

interface Turn extends ChatMessage {
  failed?: boolean;
}

/**
 * A conversation with the local assistant. With a scanId the assistant
 * knows that scan and the server keeps the history; without one it is a
 * general plant question and the history lives only in this component.
 */
export function ChatPanel({
  scanId,
  intro,
  suggestions,
  safeArea = true,
}: {
  scanId?: string;
  /** Pad for the phone's home bar; off when a tab bar sits below. */
  safeArea?: boolean;
  intro: { title: string; text: string };
  suggestions: string[];
}) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void getChatStatus().then((up) => active && setAvailable(up));
    if (scanId) {
      getScanChat(scanId)
        .then((history) => active && setTurns(history))
        .catch(() => undefined);
    }
    return () => {
      active = false;
      abort.current?.abort();
    };
  }, [scanId]);

  // Follow the answer as it is written.
  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [turns]);

  const send = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    // The server takes at most 40 messages; an even cut keeps question/answer pairs.
    const history = turns.filter((turn) => !turn.failed && turn.content).slice(-38);
    setDraft('');
    setBusy(true);
    setTurns([...turns, { role: 'user', content: question }, { role: 'assistant', content: '' }]);

    const append = (chunk: string) =>
      setTurns((current) => {
        const next = [...current];
        const last = next[next.length - 1];
        next[next.length - 1] = { ...last, content: last.content + chunk };
        return next;
      });

    abort.current = new AbortController();
    try {
      if (scanId) {
        await askAboutScan(scanId, question, append, abort.current.signal);
      } else {
        const messages = [...history, { role: 'user' as const, content: question }];
        await askFree(
          messages.map(({ role, content }) => ({ role, content })),
          append,
          abort.current.signal,
        );
      }
    } catch (cause) {
      if ((cause as Error).name === 'AbortError') return;
      setTurns((current) => {
        const next = [...current];
        next[next.length - 1] = { role: 'assistant', content: uz.chatError, failed: true };
        return next;
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={scroller} className="flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        <div className="mx-auto w-full max-w-2xl space-y-3">
          <div className="rounded-[28px] bg-leaf-800 p-5 text-paper shadow-lift dark:bg-leaf-900">
            <h2 className="text-2xl font-semibold leading-tight">{intro.title}</h2>
            <p className="mt-2 text-base leading-relaxed text-leaf-100">{intro.text}</p>
          </div>

          {available === false && (
            <p className="flex gap-2.5 rounded-2xl bg-amber-50 p-4 text-base leading-relaxed text-amber-900 dark:bg-amber-500/10 dark:text-amber-200">
              <PlugZap className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
              {uz.chatUnavailable}
            </p>
          )}

          {turns.length === 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => void send(suggestion)}
                  disabled={busy || available === false}
                  className="min-h-[44px] rounded-full border border-ink-200 bg-paper px-4 py-2 text-left text-base font-medium text-ink-800 transition-colors hover:border-leaf-400 hover:bg-leaf-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 disabled:opacity-50 dark:border-night-600 dark:bg-night-800 dark:text-ink-100 dark:hover:bg-night-700"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          {turns.map((turn, index) => (
            <Bubble key={index} turn={turn} thinking={busy && index === turns.length - 1} />
          ))}
        </div>
      </div>

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(draft);
        }}
        className="border-t border-ink-200/70 bg-paper/95 px-4 pt-3 backdrop-blur dark:border-night-700 dark:bg-night-800/95"
        style={{ paddingBottom: safeArea ? 'calc(0.75rem + env(safe-area-inset-bottom))' : '0.75rem' }}
      >
        <div className="mx-auto flex w-full max-w-2xl items-end gap-2">
          <label className="sr-only" htmlFor="chat-input">
            {uz.chatPlaceholder}
          </label>
          <textarea
            id="chat-input"
            rows={1}
            value={draft}
            maxLength={1000}
            enterKeyHint="send"
            placeholder={uz.chatPlaceholder}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send(draft);
              }
            }}
            className="max-h-32 min-h-[48px] flex-1 resize-none rounded-3xl border border-ink-200 bg-ink-50 px-4 py-3 text-base text-ink-900 placeholder:text-ink-500 focus:border-leaf-500 focus:outline-none focus:ring-4 focus:ring-leaf-400/30 dark:border-night-600 dark:bg-night-900 dark:text-white dark:placeholder:text-ink-400"
          />
          <button
            type="submit"
            aria-label={uz.chatSend}
            disabled={busy || !draft.trim()}
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-tomato-600 text-paper shadow-lift transition-colors hover:bg-tomato-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-tomato-400/50 disabled:bg-ink-300 disabled:shadow-none dark:disabled:bg-night-600"
          >
            <ArrowUp className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p data-chrome className="mx-auto mt-2 w-full max-w-2xl text-center text-xs text-ink-500 dark:text-ink-400">
          {uz.chatDisclaimer}
        </p>
      </form>
    </div>
  );
}

function Bubble({ turn, thinking }: { turn: Turn; thinking: boolean }) {
  if (turn.role === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-[85%] whitespace-pre-wrap rounded-3xl rounded-br-lg bg-leaf-700 px-4 py-3 text-base leading-relaxed text-paper dark:bg-leaf-600">
          <span className="sr-only">{uz.chatYou}: </span>
          {turn.content}
        </p>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2">
      <span className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-leaf-200 text-leaf-800 dark:bg-leaf-500/25 dark:text-leaf-200">
        <Leaf className="h-4 w-4" aria-hidden="true" />
      </span>
      <div
        className={[
          'max-w-[85%] rounded-3xl rounded-tl-lg border px-4 py-3 text-base leading-relaxed',
          turn.failed
            ? 'border-tomato-200 bg-tomato-50 text-tomato-800 dark:border-tomato-500/30 dark:bg-tomato-500/10 dark:text-tomato-200'
            : 'border-ink-200/70 bg-paper text-ink-800 shadow-soft dark:border-night-700 dark:bg-night-800 dark:text-ink-100',
        ].join(' ')}
      >
        <span className="sr-only">{uz.chatBot}: </span>
        {turn.content ? (
          <ChatText text={turn.content} />
        ) : thinking ? (
          <span className="flex items-center gap-2 text-ink-500 dark:text-ink-400">
            <span className="flex gap-1" aria-hidden="true">
              <span className="h-2 w-2 animate-bounce rounded-full bg-leaf-500 [animation-delay:-0.3s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-leaf-500 [animation-delay:-0.15s]" />
              <span className="h-2 w-2 animate-bounce rounded-full bg-leaf-500" />
            </span>
            {uz.chatThinking}
          </span>
        ) : null}
      </div>
    </div>
  );
}
