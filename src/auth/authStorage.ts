export const AUTH_CHANGE_EVENT = 'auth-change';
export const ACCESS_TOKEN_STORAGE_KEY = 'pagepaceAccessToken';
const TAB = 'pagepace:auth:tab';
const LAST = 'pagepace:auth:last';
const LEGACY = 'legacy';
const GUEST = 'guest';

function scope() {
  const pinned = sessionStorage.getItem(TAB);
  if (pinned) return pinned;
  const initial =
    localStorage.getItem(LAST) || (localStorage.getItem(ACCESS_TOKEN_STORAGE_KEY) ? LEGACY : GUEST);
  sessionStorage.setItem(TAB, initial);
  return initial;
}

function storageKey(key: string, slot = scope()) {
  return slot === LEGACY ? key : `${key}:${slot}`;
}

export function getAccessToken() {
  return scope() === GUEST
    ? null
    : localStorage.getItem(storageKey(ACCESS_TOKEN_STORAGE_KEY))?.trim() || null;
}

export function getStoredLoginId() {
  return localStorage.getItem(storageKey('loginId'))?.trim() || '';
}

export function getSessionAccountId() {
  const slot = scope();
  return /^[1-9]\d*$/.test(slot) ? slot : null;
}

export function isCurrentTokenStorageKey(key: string | null) {
  return key === null || key === storageKey(ACCESS_TOKEN_STORAGE_KEY);
}

export function saveAuthSession(accessToken: string, loginId: string, accountId: number) {
  if (!accessToken.trim() || !Number.isSafeInteger(accountId) || accountId < 1) return false;
  const next = String(accountId);
  if (scope() !== next) resetEventSelection();
  sessionStorage.setItem(TAB, next);
  localStorage.setItem(storageKey('loginId'), loginId.trim());
  localStorage.setItem(storageKey(ACCESS_TOKEN_STORAGE_KEY), accessToken.trim());
  localStorage.setItem(LAST, next);
  return true;
}

export function saveAccessToken(accessToken: string) {
  if (scope() === GUEST || !accessToken.trim()) return false;
  localStorage.setItem(storageKey(ACCESS_TOKEN_STORAGE_KEY), accessToken.trim());
  return true;
}

function resetEventSelection() {
  sessionStorage.removeItem('pagepace:personal:event');
  sessionStorage.removeItem('pagepace:admin:event');
}

/** Leave this tab signed out without ending another tab's account session. */
export function startGuestSession() {
  sessionStorage.setItem(TAB, GUEST);
  resetEventSelection();
}

export function clearAuthStorage() {
  const current = scope();
  if (current !== GUEST) {
    for (const key of [ACCESS_TOKEN_STORAGE_KEY, 'loginId', 'pagepace:auth:link']) {
      localStorage.removeItem(storageKey(key));
    }
    if (current === LEGACY) {
      localStorage.removeItem('isLoggedIn');
      localStorage.removeItem('userName');
    }
    if (localStorage.getItem(LAST) === current) localStorage.removeItem(LAST);
  }
  startGuestSession();
}

export function emitAuthChange() {
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

// A browser may open native new tabs with no opener (so sessionStorage is not copied).
// Pass a local account selector in the fragment; it contains no access/refresh token.
const LINK_MARK = /&?__pp_tab=(legacy|guest|[1-9]\d*)\.([\da-f-]{36})$/;

export function initializeTabLinks() {
  const opened = new URL(window.location.href);
  const marker = LINK_MARK.exec(opened.hash.slice(1));
  if (marker) {
    const [, requested, key] = marker;
    const knownScope = localStorage.getItem(storageKey('pagepace:auth:link', requested)) === key;
    sessionStorage.setItem(TAB, knownScope ? requested : GUEST);
    opened.hash = opened.hash.slice(1).replace(LINK_MARK, '');
    history.replaceState(history.state, '', opened);
  }
  scope();

  const rememberSource = (event: MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return;
    const target = new URL(link.href);
    if (
      target.protocol !== location.protocol ||
      target.origin !== location.origin ||
      target.pathname.startsWith('/api/')
    )
      return;
    const hash = target.hash.slice(1).replace(LINK_MARK, '');
    const newTab =
      event.type === 'contextmenu' ||
      event.button === 1 ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      link.target === '_blank';
    if (!newTab && hash === target.hash.slice(1)) return;
    target.hash = hash;
    if (newTab) {
      const slot = target.pathname === '/login' ? GUEST : scope();
      const name = storageKey('pagepace:auth:link', slot);
      const key = localStorage.getItem(name) || crypto.randomUUID();
      localStorage.setItem(name, key);
      target.hash = hash + (hash ? '&' : '') + '__pp_tab=' + slot + '.' + key;
    }
    link.href = target.href;
  };
  for (const type of ['mousedown', 'contextmenu', 'click', 'auxclick'] as const) {
    document.addEventListener(type, rememberSource, true);
  }
}
