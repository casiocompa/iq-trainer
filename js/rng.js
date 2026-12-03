// Seeded deterministic RNG (mulberry32). Every generated question must be
// reproducible from its seed, so generators take an rng, never Math.random().

const UINT32 = 0x100000000;

// Raw mulberry32: returns a function giving floats in [0, 1).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = a;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / UINT32;
  };
}

// Turns any string or number into a uint32 seed (FNV-1a over the text).
export function hashSeed(value) {
  const text = String(value);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// The only non-deterministic entry point: a fresh seed for a new attempt.
export function randomSeed() {
  if (globalThis.crypto && globalThis.crypto.getRandomValues) {
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  }
  return Math.floor(Math.random() * UINT32) >>> 0;
}

export function createRng(seed) {
  const s = typeof seed === 'number' ? seed >>> 0 : hashSeed(seed);
  const next = mulberry32(s);

  const rng = {
    seed: s,
    next,
    // Integer in [min, max], both inclusive.
    int(min, max) {
      if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
        throw new RangeError(`rng.int: bad range ${min}..${max}`);
      }
      return min + Math.floor(next() * (max - min + 1));
    },
    chance(p) {
      return next() < p;
    },
    pick(list) {
      if (!list.length) throw new RangeError('rng.pick: empty list');
      return list[Math.floor(next() * list.length)];
    },
    // Returns a new shuffled array (Fisher–Yates); the input is not changed.
    shuffle(list) {
      const out = list.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
    // k distinct items from the list, in random order.
    sample(list, k) {
      if (k > list.length) throw new RangeError('rng.sample: k > length');
      return rng.shuffle(list).slice(0, k);
    },
    // A child seed: lets one attempt seed derive per-question seeds.
    fork(label) {
      return createRng(hashSeed(`${s}:${label}`));
    },
  };
  return rng;
}
