import { useRef, useState } from 'react';
import { WifiOff } from 'lucide-react';
import { uz } from './i18n/uz';
import { useOnline } from './hooks/useOnline';
import { AboutScreen } from './components/AboutScreen';
import { ChatScreen } from './components/ChatScreen';
import { HistoryScreen } from './components/HistoryScreen';
import { ScanScreen } from './components/ScanScreen';
import { ResultScreen } from './components/ResultScreen';
import { ScanDetailSheet } from './components/ScanDetailSheet';
import { goBack, goHome, navigate, useRoute, type Route } from './lib/router';
import type { ScanDetail } from './types';
import { BottomNav, TopNav } from './components/Navigation';
import { Logo } from './components/Logo';
import type { Tab } from './types-ui';

const TAB_OF: Record<Route['page'], Tab> = {
  scan: 'scan',
  result: 'scan',
  chat: 'chat',
  history: 'history',
  about: 'about',
};

export default function App() {
  const route = useRoute();
  const tab = TAB_OF[route.page];
  const [historyKey, setHistoryKey] = useState(0);
  // The analyze response, so the result page shows without a second request.
  // A ref, not state: navigate() re-renders synchronously, before a state
  // update queued just ahead of it would land.
  const lastScan = useRef<ScanDetail | null>(null);
  const online = useOnline();
  const chat = tab === 'chat';

  // Home pushes a new entry; moving between the other tabs replaces it, so
  // Back from any tab returns home, and Back from home is the only way out.
  const setTab = (next: Tab) => {
    if (next === 'scan') goHome();
    else navigate({ page: next, ...(next === 'history' ? { id: null, chat: false } : {}) } as Route,
      { replace: tab !== 'scan' });
  };

  return (
    // The chat tab is a fixed-height column (messages scroll, the composer
    // stays put); every other tab scrolls the page as normal.
    <div
      className={[
        'flex flex-col bg-ink-50 dark:bg-night-900',
        chat ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]',
      ].join(' ')}
    >
      <header className="sticky top-0 z-30 border-b border-ink-200/70 bg-paper/95 backdrop-blur dark:border-night-700 dark:bg-night-800/95">
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Logo className="h-9 w-9 shrink-0" />
            <div className="min-w-0 leading-tight">
              <span className="font-display block truncate text-xl font-semibold text-ink-900 dark:text-white">
                {uz.appName}
              </span>
              <span data-chrome className="block truncate text-xs text-ink-500 dark:text-ink-400">
                {uz.appTagline}
              </span>
            </div>
          </div>
          <TopNav active={tab} onChange={setTab} />
        </div>
      </header>

      {!online && (
        <p
          data-chrome
          role="status"
          className="flex items-center justify-center gap-2 bg-amber-100 px-4 py-2.5 text-center text-sm font-medium text-amber-900 dark:bg-amber-500/15 dark:text-amber-200"
        >
          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          {uz.offlineBanner}
        </p>
      )}

      {chat ? (
        <main className="flex min-h-0 flex-1 flex-col">
          <ChatScreen />
        </main>
      ) : (
      <main className="flex-1 px-4 py-4">
        <div className="mx-auto w-full max-w-3xl">
          {route.page === 'scan' && (
            <ScanScreen
              online={online}
              reloadKey={historyKey}
              onResult={(scan) => {
                lastScan.current = scan;
                setHistoryKey((key) => key + 1);
                navigate({ page: 'result', id: scan.id, chat: false });
              }}
              onOpenChat={() => setTab('chat')}
              onOpenHistory={() => setTab('history')}
              onOpenScan={(id) => navigate({ page: 'history', id, chat: false })}
            />
          )}
          {route.page === 'result' && (
            <ResultScreen
              scanId={route.id}
              initial={lastScan.current}
              chatOpen={route.chat}
              onOpenChat={() => navigate({ page: 'result', id: route.id, chat: true })}
              onCloseChat={() => goBack({ page: 'result', id: route.id, chat: false })}
              onNewScan={goHome}
            />
          )}
          {route.page === 'history' && (
            <>
              <HistoryScreen
                reloadKey={historyKey}
                onStartScan={goHome}
                onOpen={(id) => navigate({ page: 'history', id, chat: false })}
              />
              {route.id && (
                <ScanDetailSheet
                  scanId={route.id}
                  chatOpen={route.chat}
                  onClose={() => goBack({ page: 'history', id: null, chat: false })}
                  onOpenChat={() => navigate({ page: 'history', id: route.id!, chat: true })}
                  onCloseChat={() => goBack({ page: 'history', id: route.id, chat: false })}
                />
              )}
            </>
          )}
          {tab === 'about' && <AboutScreen />}
        </div>
      </main>
      )}

      <BottomNav active={tab} onChange={setTab} />
    </div>
  );
}
