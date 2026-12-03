// Hash router: "#/exam" → screen "exam"; "#/training/series" → screen
// "training" with params ["series"]. Unknown or empty hash → "home".
// A screen is { titleKey, render(params) → Node }.

const screens = new Map();
const listeners = new Set();
let fallback = 'home';

export function register(name, screen) {
  screens.set(name, screen);
}

export function setFallback(name) {
  fallback = name;
}

export function parse(hash) {
  const path = String(hash || '').replace(/^#\/?/, '').split('?')[0];
  let parts;
  try {
    parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  } catch (e) {
    // A broken escape ("#/exam/%E0%A4%A") is a bad link: open the fallback.
    return { name: fallback, params: [] };
  }
  const [name, ...params] = parts;
  return { name: name && screens.has(name) ? name : fallback, params };
}

export function href(name, ...params) {
  return `#/${[name, ...params].map(encodeURIComponent).join('/')}`;
}

export function onRoute(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function current() {
  return parse(location.hash);
}

export function start() {
  const run = () => {
    const route = current();
    const screen = screens.get(route.name);
    listeners.forEach((fn) => fn(route, screen));
  };
  window.addEventListener('hashchange', run);
  run();
}
