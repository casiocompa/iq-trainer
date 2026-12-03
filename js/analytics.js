// Anonymous statistics (plan session 9). The only network traffic of the app
// besides its own files: a GET to the counter's /count URL, sent by our own
// fetch — no counter script, no cookies (credentials: 'omit'), no referrer.
//
// What goes out: the event path and the app version, nothing else —
//   open                         the app was opened
//   start/<mode>[/<section>]     an exam, training or exercise began
//   finish/<mode>[/<section>][/<band>]   it ended; band = share of right
//                                answers in steps of 20 % ("60-79")
// No answers, no times, no ids, no screen size.
//
// Events are queued in the store first (at most QUEUE_LIMIT, the oldest are
// dropped) and leave when a request succeeds; offline they wait and go out
// when the network is back (the `online` event, the next event, the app
// coming to the foreground). With the switch off nothing is queued or sent.
// GoatCounter takes no timestamps on this API: a queued event is counted at
// the moment it is delivered.
import { store as appStore } from './store.js';
import { ANALYTICS, countEndpoint } from './config.js';
import { APP_VERSION } from './version.js';

export const QUEUE_LIMIT = 200;
export const QUEUE_KEY = 'analyticsQueue';
export const PREF_KEY = 'analytics';
// A request that hangs longer than this is aborted; the event stays queued.
export const SEND_TIMEOUT_MS = 10000;

// "0-19" … "80-100".
export function scoreBand(percent) {
  const p = Math.max(0, Math.min(100, Math.round(Number(percent) || 0)));
  const from = Math.min(80, Math.floor(p / 20) * 20);
  return `${from}-${from === 80 ? 100 : from + 19}`;
}

const SAFE = /^[a-z0-9-]+$/;

// Path of an event; parts outside [a-z0-9-] are dropped, so no free text
// can ever reach the counter.
export function eventPath(name, { mode = null, section = null, percent = null } = {}) {
  const parts = [name, mode, section, percent === null || percent === undefined ? null : scoreBand(percent)];
  return parts.filter((p) => p !== null && p !== undefined && SAFE.test(String(p))).join('/');
}

export function countUrl(endpoint, event, rnd = Math.random().toString(36).slice(2, 10)) {
  const q = new URLSearchParams({ p: event.p, t: event.t, e: 'true', rnd });
  return `${endpoint}${endpoint.includes('?') ? '&' : '?'}${q}`;
}

function defaultSend(url, { signal } = {}) {
  return fetch(url, {
    signal,
    method: 'GET',
    mode: 'no-cors',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
    keepalive: true,
  });
}

function defaultOnline() {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

// endpoint: a string or a function returning one ('' = not configured).
export function createAnalytics({
  store = appStore,
  endpoint = () => countEndpoint(ANALYTICS),
  send = defaultSend,
  isOnline = defaultOnline,
  version = APP_VERSION,
  timeoutMs = SEND_TIMEOUT_MS,
} = {}) {
  const url = () => (typeof endpoint === 'function' ? endpoint() : endpoint) || '';
  let flushing = null;
  let inFlight = null; // AbortController of the request being sent
  let rerun = false;
  let nextId = 0;

  const queue = () => {
    const list = store.get(QUEUE_KEY, []);
    return Array.isArray(list) ? list : [];
  };

  const api = {
    configured: () => !!url(),
    // On by default; the switch in Settings stores false. A store that is
    // not persistent (private mode, full storage) could not keep a "no",
    // so then nothing is sent.
    enabled: () => api.configured() && store.persistent !== false && store.get(PREF_KEY, {})?.enabled !== false,
    preference: () => store.get(PREF_KEY, {})?.enabled !== false,
    setEnabled(on) {
      store.set(PREF_KEY, { enabled: !!on });
      if (!on) {
        store.remove(QUEUE_KEY);
        if (inFlight) inFlight.abort(); // the request already on its way stops too
      } else api.flush();
    },
    queue,

    track(name, params) {
      if (!api.enabled()) return null;
      const p = eventPath(name, params);
      if (!p) return null;
      const event = { id: `${Date.now().toString(36)}-${(nextId++).toString(36)}`, p, t: `v${version}` };
      store.update(QUEUE_KEY, (list) => {
        const next = [...(Array.isArray(list) ? list : []), event];
        return next.length > QUEUE_LIMIT ? next.slice(next.length - QUEUE_LIMIT) : next;
      }, []);
      api.flush();
      return event;
    },

    // Sends queued events one by one; stops at the first failure and keeps
    // the rest. Resolves to the number of events sent.
    // Events added while a flush runs are picked up by the same loop.
    flush() {
      if (flushing) { rerun = true; return flushing; }
      const pass = async () => {
        let sent = 0;
        while (api.enabled() && isOnline()) {
          const [event] = queue();
          if (!event) break;
          const controller = typeof AbortController === 'function' ? new AbortController() : null;
          const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
          inFlight = controller;
          try {
            await send(countUrl(url(), event), { signal: controller ? controller.signal : undefined });
          } catch (e) {
            break;
          } finally {
            if (timer) clearTimeout(timer);
            inFlight = null;
          }
          if (!api.enabled()) break;
          store.update(QUEUE_KEY, (list) => (Array.isArray(list) ? list.filter((x) => x.id !== event.id) : []), []);
          sent += 1;
        }
        return sent;
      };
      const run = async () => {
        let sent = 0;
        do {
          rerun = false;
          sent += await pass();
        } while (rerun);
        return sent;
      };
      const promise = run().catch(() => 0).finally(() => {
        if (flushing === promise) flushing = null;
      });
      flushing = promise;
      return promise;
    },
  };
  return api;
}

export const analytics = createAnalytics();

export function track(name, params) {
  try {
    return analytics.track(name, params);
  } catch (e) {
    return null; // statistics must never break the app
  }
}

// Called once from js/app.js: counts the opening and sends what was queued
// offline whenever the network or the app comes back.
export function initAnalytics() {
  track('open');
  window.addEventListener('online', () => analytics.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') analytics.flush();
  });
}
