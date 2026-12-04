import { useSyncExternalStore } from 'react';

/**
 * Hash routes, so the phone's Back button moves between screens instead of
 * leaving the site, and so no server needs rewrite rules (FastAPI, Netlify
 * and the demo tunnel all serve one index.html).
 *
 *   #/                    home (scan)
 *   #/natija/<id>         the result of a scan just taken
 *   #/natija/<id>/suhbat  chat about it
 *   #/suhbat              general chat
 *   #/tarix               history
 *   #/tarix/<id>          a saved scan, over the history list
 *   #/tarix/<id>/suhbat   chat about a saved scan
 *   #/haqida              about
 */
export type Route =
  | { page: 'scan' }
  | { page: 'result'; id: string; chat: boolean }
  | { page: 'chat' }
  | { page: 'history'; id: string | null; chat: boolean }
  | { page: 'about' };

const ID = /^[A-Za-z0-9_-]{1,64}$/;

export function parse(hash: string): Route {
  const [head, id, sub] = hash.replace(/^#\/?/, '').split('/');
  const chat = sub === 'suhbat';
  const validId = !!id && ID.test(id);
  switch (head) {
    case 'natija':
      return validId ? { page: 'result', id, chat } : { page: 'scan' };
    case 'suhbat':
      return { page: 'chat' };
    case 'tarix':
      return validId ? { page: 'history', id, chat } : { page: 'history', id: null, chat: false };
    case 'haqida':
      return { page: 'about' };
    default:
      return { page: 'scan' };
  }
}

export function toHash(route: Route): string {
  switch (route.page) {
    case 'scan':
      return '#/';
    case 'result':
      return `#/natija/${route.id}${route.chat ? '/suhbat' : ''}`;
    case 'chat':
      return '#/suhbat';
    case 'history':
      return route.id ? `#/tarix/${route.id}${route.chat ? '/suhbat' : ''}` : '#/tarix';
    case 'about':
      return '#/haqida';
  }
}

// How many entries this app has pushed above the one the visitor landed on.
// Going back is only safe while this is above zero; at zero, Back would
// leave the site, so "close" replaces the entry instead.
const depth = (): number => (window.history.state?.pomidorDepth as number | undefined) ?? 0;

let current = parse(window.location.hash);
const listeners = new Set<() => void>();
let homeAfterPop = false;

function emit() {
  current = parse(window.location.hash);
  listeners.forEach((listener) => listener());
}

window.addEventListener('popstate', () => {
  if (homeAfterPop) {
    homeAfterPop = false;
    if (parse(window.location.hash).page !== 'scan') {
      window.history.replaceState({ pomidorDepth: 0 }, '', '#/');
    }
  }
  emit();
});
window.addEventListener('hashchange', emit);

export function navigate(route: Route, { replace = false } = {}) {
  const hash = toHash(route);
  if (hash === toHash(current)) return;
  if (replace) window.history.replaceState({ pomidorDepth: depth() }, '', hash);
  else window.history.pushState({ pomidorDepth: depth() + 1 }, '', hash);
  emit();
}

/** Close the top screen: a real Back when we pushed it, else go to `parent`. */
export function goBack(parent: Route) {
  if (depth() > 0) window.history.back();
  else navigate(parent, { replace: true });
}

/** Return to the home screen, unwinding what we pushed, never leaving the site. */
export function goHome() {
  const steps = depth();
  if (steps > 0) {
    homeAfterPop = true;
    window.history.go(-steps);
  } else {
    navigate({ page: 'scan' }, { replace: true });
  }
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );
}
