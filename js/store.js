// localStorage wrapper with the schema version in the key: "iq.v1.<name>".
// A storage that throws (Safari private mode, quota) degrades to memory,
// so the app keeps working for the current visit.

export const PREFIX = 'iq';
export const SCHEMA_VERSION = 1;

// Migrations from older schema versions: { 1: (read) => {...} } would move
// data written as v1 into v2. Empty until the schema changes.
const MIGRATIONS = {};

// Keys carried to every new schema version as they are, unless a migration
// writes them itself: the "no statistics" choice must survive a schema change.
export const CARRY_KEYS = ['analytics'];

function memoryStorage() {
  const map = new Map();
  return {
    get length() { return map.size; },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

function usable(storage) {
  try {
    const probe = `${PREFIX}.probe`;
    storage.setItem(probe, '1');
    storage.removeItem(probe);
    return true;
  } catch (e) {
    return false;
  }
}

export function createStore(storage, version = SCHEMA_VERSION, migrations = MIGRATIONS) {
  let backend = storage && usable(storage) ? storage : memoryStorage();
  const prefix = `${PREFIX}.v${version}.`;

  function ownKeys(p = prefix) {
    const keys = [];
    for (let i = 0; i < backend.length; i++) {
      const k = backend.key(i);
      if (k && k.startsWith(p)) keys.push(k);
    }
    return keys;
  }

  const store = {
    version,
    prefix,
    get persistent() { return backend === storage; },

    get(name, fallback = null) {
      const raw = backend.getItem(prefix + name);
      if (raw === null) return fallback;
      try {
        return JSON.parse(raw);
      } catch (e) {
        return fallback;
      }
    },

    set(name, value) {
      const raw = JSON.stringify(value);
      try {
        backend.setItem(prefix + name, raw);
      } catch (e) {
        // Quota or a storage that broke mid-visit: keep the data in memory.
        if (backend === storage) {
          const mem = memoryStorage();
          ownKeys().forEach((k) => mem.setItem(k, backend.getItem(k)));
          backend = mem;
        }
        backend.setItem(prefix + name, raw);
      }
      return value;
    },

    update(name, fn, fallback = null) {
      return store.set(name, fn(store.get(name, fallback)));
    },

    remove(name) {
      backend.removeItem(prefix + name);
    },

    keys() {
      return ownKeys().map((k) => k.slice(prefix.length));
    },

    // Removes only this app's keys of this schema version.
    clear() {
      ownKeys().forEach((k) => backend.removeItem(k));
    },

    // Runs migrations from any older version present, then drops old keys.
    migrate() {
      for (let v = 1; v < version; v++) {
        const old = `${PREFIX}.v${v}.`;
        const keys = ownKeys(old);
        if (!keys.length) continue;
        const step = migrations[v];
        const read = (name) => {
          const raw = backend.getItem(old + name);
          try { return raw === null ? null : JSON.parse(raw); } catch (e) { return null; }
        };
        const moved = (step && step(read)) || {};
        Object.keys(moved).forEach((name) => store.set(name, moved[name]));
        CARRY_KEYS.forEach((name) => {
          if (name in moved || backend.getItem(prefix + name) !== null) return;
          const value = read(name);
          if (value !== null) store.set(name, value);
        });
        keys.forEach((k) => backend.removeItem(k));
      }
    },
  };
  return store;
}

function defaultStorage() {
  try {
    return globalThis.localStorage;
  } catch (e) {
    return null;
  }
}

// The app-wide store.
export const store = createStore(defaultStorage());
