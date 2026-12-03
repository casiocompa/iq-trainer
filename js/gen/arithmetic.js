// Arithmetic word problems: percents, proportions, speed/time, prices,
// fractions. All texts are templates in i18n (gen.arithmetic.*); numbers are
// chosen so that the answer is a whole number or a simple fraction.
import { t } from '../i18n.js';
import { buildQuestion, numericWrong, clampLevel, fmt, tv, tp, gcd, frac } from './core.js';

const SECTION = 'arithmetic';
const A = 'gen.arithmetic';

const unit = (key) => (n) => t(`gen.unit.${key}`, { n: fmt(n) });
const plain = (n) => fmt(n);
const counted = (formsKey) => (n) => tp(`gen.forms.${formsKey}`, n);
const step = (rng, from, to, by) => from + by * rng.int(0, Math.floor((to - from) / by));
const whole = (x) => (Number.isInteger(x) ? x : Math.round(x));
// 50000 → "50 000" (non-breaking space)
const grouped = (n) => (n < 10000 ? String(n) : String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0'));

// Percents ------------------------------------------------------------------

function percentOf(rng) {
  const p = rng.pick([5, 10, 20, 25, 30, 40, 50, 75]);
  const n = (100 / gcd(p, 100)) * rng.int(2, 12) * rng.pick([1, 1, 10]);
  const a = (n * p) / 100;
  return {
    prompt: tv(rng, `${A}.percentOf.prompt`, { p, n }),
    answer: a, format: plain,
    wrong: [(n * p) / 10, n - p, n - a, a * 2, n / p],
    explanation: t(`${A}.percentOf.explain`, { p, n, a }),
  };
}

function discount(rng, level, up = false) {
  const n = step(rng, 100, 1200, 20);
  const p = rng.pick([10, 15, 20, 25, 30, 50]);
  const d = (n * p) / 100;
  const a = up ? n + d : n - d;
  const key = up ? 'raise' : 'discount';
  return {
    prompt: tv(rng, `${A}.${key}.prompt`, { p, n }),
    answer: a, format: unit('uah'),
    wrong: [d, up ? n + p : n - p, up ? n - d : n + d, a + 10, a - 10],
    explanation: t(`${A}.${key}.explain`, { p, n, d, a }),
  };
}

const raise = (rng, level) => discount(rng, level, true);

function ratio(rng) {
  const n = rng.pick([20, 25, 40, 50, 80, 200]);
  const a = rng.pick([5, 10, 15, 20, 25, 30, 35, 40, 45, 55, 60, 65, 70, 75, 80, 85, 90, 95]
    .filter((x) => Number.isInteger((x * n) / 100) && (x * n) / 100 !== x));
  const k = (a * n) / 100;
  return {
    prompt: tv(rng, `${A}.ratio.prompt`, { n, k }),
    answer: a, format: unit('pct'),
    wrong: [100 - a, k, n - k, a + 10, a - 10, a + 5, a - 5].filter((x) => x < 100),
    explanation: t(`${A}.ratio.explain`, { n, k, a }),
  };
}

function original(rng) {
  const n = step(rng, 100, 1000, 20);
  const p = rng.pick([10, 20, 25, 40, 50]);
  const m = n - (n * p) / 100;
  return {
    prompt: tv(rng, `${A}.original.prompt`, { p, m }),
    answer: n, format: unit('uah'),
    wrong: [whole((m * (100 + p)) / 100), m + p, n + (n * p) / 100, n + 20, n - 20],
    explanation: t(`${A}.original.explain`, { p, q: 100 - p, m, a: n }),
  };
}

function twoStep(rng) {
  const n = step(rng, 100, 1000, 100);
  const p = rng.pick([10, 20, 50]);
  const up = (n * (100 + p)) / 100;
  const a = (up * (100 - p)) / 100;
  return {
    prompt: tv(rng, `${A}.twoStep.prompt`, { p, n }),
    answer: a, format: unit('uah'),
    wrong: [n, up, n - (n * p) / 100, n - p, a + 10],
    explanation: t(`${A}.twoStep.explain`, { p, n, up, a }),
  };
}

// Proportions ---------------------------------------------------------------

const DIRECT = [
  { key: 'apples', unit: 'uah', u: [8, 30] },
  { key: 'cloth', unit: 'uah', u: [40, 90] },
  { key: 'fuel', unit: 'km', u: [8, 15] },
];

function direct(rng, level) {
  const v = rng.pick(DIRECT);
  let k;
  let m;
  let c;
  let a;
  let u = null;
  if (level === 1) {
    u = rng.int(v.u[0], v.u[1]);
    k = rng.int(2, 6);
    m = rng.int(k + 1, 12);
    c = u * k;
    a = u * m;
  } else {
    // Unit value is a half: 4 → 10, so the way through "one unit" is harder.
    const u2 = rng.int(v.u[0], v.u[1]) * 2 + 1;
    k = rng.pick([2, 4, 6]);
    m = rng.pick([2, 4, 6, 8, 10, 12].filter((x) => x !== k));
    c = (u2 * k) / 2;
    a = (u2 * m) / 2;
  }
  return {
    prompt: t(`${A}.direct.${v.key}`, { k, c, m }),
    answer: a, format: unit(v.unit),
    wrong: [c + (m - k), c * m, c + m, whole((c * k) / m), u || whole(c / k), a + (u || 5)],
    explanation: u
      ? t(`${A}.direct.explainUnit`, { k, c, m, u, a })
      : t(`${A}.direct.explainRatio`, { k, c, m, a }),
  };
}

const INVERSE = [
  { key: 'workers', forms: 'worker', format: counted('day'), span: counted('day') },
  { key: 'pumps', forms: 'pump', format: counted('hour'), span: counted('hourAcc') },
  { key: 'tractors', forms: 'tractor', format: counted('day'), span: counted('day') },
];

function inverse(rng, level) {
  const v = rng.pick(INVERSE);
  const [lo, hi] = level === 2 ? [2, 8] : [3, 15];
  const k = rng.int(lo, hi);
  let m = rng.int(lo, hi);
  if (m === k) m = k === hi ? lo : k + 1;
  const g = gcd(k, m);
  let mult = rng.int(1, level === 2 ? 3 : 4);
  if ((mult * Math.max(k, m)) / g > 24) mult = 1; // keep days and hours realistic
  const d = (mult * m) / g;
  const a = (mult * k) / g;
  return {
    prompt: t(`${A}.inverse.${v.key}`, {
      k: tp(`gen.forms.${v.forms}`, k), m: tp(`gen.forms.${v.forms}`, m),
      d: v.span(d), // accusative form after the preposition
    }),
    answer: a, format: v.format,
    wrong: [whole((d * m) / k), d + (k - m), d + (m - k), d, a + 1, a - 1],
    explanation: t(`${A}.inverse.explain`, { k, m, d, w: k * d, a: v.format(a) }),
  };
}

const SCALES = [
  { s: 25000, m: 250, c: [4, 8, 12, 16] },
  { s: 50000, m: 500, c: [2, 4, 6, 8, 10, 12, 14] },
  { s: 100000, m: 1000, c: [2, 3, 4, 5, 6, 7, 8, 9, 11, 12] },
  { s: 200000, m: 2000, c: [2, 3, 4, 5, 6, 7, 8, 9] },
];

function scale(rng) {
  const v = rng.pick(SCALES);
  const c = rng.pick(v.c);
  const a = (c * v.m) / 1000;
  return {
    prompt: tv(rng, `${A}.scale.prompt`, { s: grouped(v.s), c }),
    answer: a, format: unit('km'),
    wrong: [a * 10, c, a * 2, a * 100, a * 4, a / 2],
    explanation: t(`${A}.scale.explain`, { s: grouped(v.s), m: v.m, c, total: grouped(c * v.m), a }),
  };
}

// Speed, time, distance -----------------------------------------------------

const MOVERS = [
  { key: 'column', v: [20, 50, 5] },
  { key: 'cyclist', v: [12, 24, 2] },
  { key: 'train', v: [60, 110, 10] },
  { key: 'car', v: [50, 90, 10] },
];

function distance(rng) {
  const m = rng.pick(MOVERS);
  const v = step(rng, ...m.v);
  const h = rng.int(2, 6);
  const a = v * h;
  return {
    prompt: t(`${A}.distance.${m.key}`, { v, h }),
    answer: a, format: unit('km'),
    wrong: [v + h, v * (h + 1), v * (h - 1), a + 10, a - 10],
    explanation: t(`${A}.distance.explain`, { v, h, a }),
  };
}

function time(rng) {
  const m = rng.pick(MOVERS);
  const v = step(rng, ...m.v);
  const a = rng.int(2, 7);
  const s = v * a;
  return {
    prompt: t(`${A}.time.${m.key}`, { v, s }),
    answer: a, format: counted('hour'),
    wrong: [a + 1, a - 1, a + 2, a * 2, a + 3],
    explanation: t(`${A}.time.explain`, { v, s, a }),
  };
}

function speed(rng) {
  const m = rng.pick(MOVERS);
  const a = step(rng, ...m.v);
  const h = rng.int(2, 6);
  const s = a * h;
  return {
    prompt: t(`${A}.speed.${m.key}`, { s, h }),
    answer: a, format: unit('kmh'),
    wrong: [whole(s / (h + 1)), whole(s / (h - 1)), a + 10, a - 5, a + 5, s - h],
    explanation: t(`${A}.speed.explain`, { s, h, a }),
  };
}

const MINUTES = [];
for (const [key, speeds] of [['walker', [4, 6]], ['cyclist', [12, 15, 18]], ['car', [60, 90]]]) {
  for (const v of speeds) {
    for (const min of [10, 15, 20, 30, 40, 45, 90]) {
      if ((v * min) % 60 === 0 && (v * min) / 60 >= 2) MINUTES.push({ key, v, min });
    }
  }
}

function minutes(rng) {
  const { key, v, min } = rng.pick(MINUTES);
  const a = (v * min) / 60;
  return {
    prompt: t(`${A}.minutes.${key}`, { v, min }),
    answer: a, format: unit('km'),
    wrong: [a * 2, whole((v * min) / 100), whole((v * 60) / min), a + 1, a - 1, v],
    explanation: t(`${A}.minutes.explain`, { v, min, a }),
  };
}

function meeting(rng) {
  const v1 = step(rng, 40, 90, 10);
  let v2 = step(rng, 40, 90, 10);
  if (v2 === v1) v2 = v1 === 90 ? 60 : v1 + 10;
  const a = rng.int(2, 5);
  const s = (v1 + v2) * a;
  return {
    prompt: tv(rng, `${A}.meeting.prompt`, { s, v1, v2 }),
    answer: a, format: counted('hour'),
    wrong: [whole(s / Math.abs(v1 - v2)), whole(s / v1), whole(s / v2), a + 1, a - 1],
    explanation: t(`${A}.meeting.explain`, { s, v1, v2, sum: v1 + v2, a }),
  };
}

const CATCHUP = [];
for (const v1 of [4, 5, 6]) {
  for (const h of [1, 2, 3]) {
    for (let diff = 2; diff <= 16; diff++) {
      if ((v1 * h) % diff === 0 && v1 + diff >= 8 && v1 + diff <= 20) {
        CATCHUP.push({ v1, h, v2: v1 + diff, a: (v1 * h) / diff });
      }
    }
  }
}

function catchup(rng) {
  const { v1, h, v2, a } = rng.pick(CATCHUP);
  return {
    prompt: tv(rng, `${A}.catchup.prompt`, { v1, v2, h }),
    answer: a, format: counted('hour'),
    wrong: [a + h, whole((v1 * h) / v2) || a + 2, h === a ? a + 3 : h, a + 1, a - 1, a + 2],
    explanation: t(`${A}.catchup.explain`, { v1, v2, h, d: v1 * h, diff: v2 - v1, a }),
  };
}

// Prices ---------------------------------------------------------------------

const BASKETS = [
  { key: 'stationery', a: 'pen', b: 'notebook', p: [6, 20], q: [12, 40] },
  { key: 'food', a: 'loaf', b: 'milk', p: [18, 35], q: [30, 55] },
];

function total(rng) {
  const v = rng.pick(BASKETS);
  const p = rng.int(...v.p);
  let q = rng.int(...v.q);
  if (q === p) q += 3;
  const x = rng.int(2, 5);
  const y = rng.int(2, 5);
  const a = x * p + y * q;
  return {
    prompt: t(`${A}.total.${v.key}`, { p, q, a: tp(`gen.forms.${v.a}`, x), b: tp(`gen.forms.${v.b}`, y) }),
    answer: a, format: unit('uah'),
    wrong: [x * q + y * p, x * p + q, p + q, p + y * q, a + 10, a - 10],
    explanation: t(`${A}.total.explain`, { p, q, x, y, xp: x * p, yq: y * q, a }),
  };
}

function change(rng) {
  const tickets = rng.chance(0.5);
  const k = rng.int(2, 6);
  const p = tickets ? step(rng, 60, 150, 10) : rng.int(22, 48);
  const cost = k * p;
  const n = [100, 200, 500, 1000].find((x) => x > cost);
  const a = n - cost;
  return {
    prompt: tickets
      ? t(`${A}.change.tickets`, { k: tp('gen.forms.ticket', k), p, n })
      : t(`${A}.change.sugar`, { k, p, n }),
    answer: a, format: unit('uah'),
    wrong: [cost, n - p, a + 10, a - 10, a + p, a + 20],
    explanation: t(`${A}.change.explain`, { k, p, n, cost, a }),
  };
}

function cheaper(rng) {
  const k1 = rng.pick([2, 4, 5]);
  const k2 = k1 * rng.pick([2, 3]);
  const u1 = rng.int(8, 20);
  const a = rng.int(1, 4);
  const u2 = u1 - a;
  const c1 = k1 * u1;
  const c2 = k2 * u2;
  return {
    prompt: tv(rng, `${A}.cheaper.prompt`, { k1, k2, c1, c2 }),
    answer: a, format: unit('uah'),
    wrong: [c2 - c1, u2, u1, a + 1, a + 2, a - 1],
    explanation: t(`${A}.cheaper.explain`, { k1, k2, c1, c2, u1, u2, a }),
  };
}

function mix(rng) {
  const x = rng.int(1, 5);
  let y = rng.int(1, 5);
  if (y === x) y = x === 5 ? 2 : x + 1;
  const d = ((x + y) / gcd(y, x + y)) * rng.int(1, 2);
  const p = step(rng, 40, 120, 10);
  const q = p + d * 2;
  const a = p + (y * d * 2) / (x + y);
  return {
    prompt: tv(rng, `${A}.mix.prompt`, { x, y, p, q }),
    answer: a, format: unit('uah'),
    wrong: [(p + q) / 2, p + q, whole(p + (x * d * 2) / (x + y)), a + 2, a - 2, a + 5],
    explanation: t(`${A}.mix.explain`, { x, y, p, q, xp: x * p, yq: y * q, sum: x * p + y * q, w: x + y, a }),
  };
}

// Fractions ------------------------------------------------------------------

function properFraction(rng, dens, minNum = 1) {
  const den = rng.pick(dens);
  const nums = [];
  for (let i = minNum; i < den; i++) if (gcd(i, den) === 1) nums.push(i);
  return { num: rng.pick(nums), den };
}

function fractionOf(rng) {
  const { num, den } = properFraction(rng, [2, 3, 4, 5, 6]);
  const n = den * rng.int(2, 12);
  const a = (n * num) / den;
  const pages = rng.chance(0.4);
  return {
    prompt: pages
      ? t(`${A}.fractionOf.pages`, { f: `${num}/${den}`, n: tp('gen.forms.page', n) })
      : tv(rng, `${A}.fractionOf.prompt`, { f: `${num}/${den}`, n }),
    answer: a, format: plain,
    wrong: [num > 1 ? n / den : n - a, (n * den) / num, n - a, n / den + num, a + den, a + 1],
    explanation: t(`${A}.fractionOf.explain`, { n, num, den, part: n / den, a }),
  };
}

function fractionWhole(rng) {
  const { num, den } = properFraction(rng, [3, 4, 5, 6, 8], 2);
  const u = rng.int(2, 12);
  const m = u * num;
  const a = u * den;
  return {
    prompt: tv(rng, `${A}.fractionWhole.prompt`, { f: `${num}/${den}`, m }),
    answer: a, format: unit('km'),
    wrong: [(m * num) / den, m + u, m * den, m + den, a + u, a - u].filter((x) => x !== m),
    explanation: t(`${A}.fractionWhole.explain`, { num, den, m, u, a }),
  };
}

function fractionRest(rng) {
  const { num, den } = properFraction(rng, [3, 4, 5, 6, 8]);
  const n = den * rng.int(2, 10);
  const used = (n * num) / den;
  const a = n - used;
  return {
    prompt: tv(rng, `${A}.fractionRest.prompt`, { f: `${num}/${den}`, n }),
    answer: a, format: unit('l'),
    wrong: [used, n / den, n - num, n - den, a + 1, a + den],
    explanation: t(`${A}.fractionRest.explain`, { n, num, den, used, a }),
  };
}

const SUMS = [];
const DENS = [2, 3, 4, 5, 6, 8];
for (const b of DENS) {
  for (const d of DENS) {
    if (b === d) continue;
    for (let a = 1; a < b; a++) {
      for (let c = 1; c < d; c++) {
        if (gcd(a, b) !== 1 || gcd(c, d) !== 1) continue;
        if (a * d + c * b < b * d) SUMS.push({ a, b, c, d, sign: 1 });
        if (a * d - c * b > 0) SUMS.push({ a, b, c, d, sign: -1 });
      }
    }
  }
}

function fractionAdd(rng) {
  const { a, b, c, d, sign } = rng.pick(SUMS);
  const l = (b * d) / gcd(b, d);
  const x = (a * l) / b;
  const y = (c * l) / d;
  const s = x + sign * y;
  const correct = frac(s, l);
  const key = sign > 0 ? 'plus' : 'minus';
  const naiveNum = a + sign * c;
  const naiveDen = sign > 0 ? b + d : Math.abs(b - d);
  const wrong = [
    naiveNum > 0 && naiveDen > 0 ? frac(naiveNum, naiveDen) : null,
    naiveNum > 0 ? frac(naiveNum, l) : null,
    naiveNum > 0 ? frac(naiveNum, b * d) : null,
    frac(s + 1, l), s > 1 ? frac(s - 1, l) : null, frac(s, l + 1), frac(s + 2, l), frac(s, l * 2),
  ].filter((w) => w && w.includes('/'));
  const reduced = correct !== `${s}/${l}`;
  return {
    prompt: t(`${A}.fractionAdd.${key}`, { f1: `${a}/${b}`, f2: `${c}/${d}` }),
    correct, wrongText: wrong,
    explanation: t(`${A}.fractionAdd.explain${sign > 0 ? 'Plus' : 'Minus'}`, { l, x, y, s })
      + (reduced ? ` ${t(`${A}.fractionAdd.reduce`, { s, l, a: correct })}` : ''),
    meta: { value: s / l },
  };
}

const MAKERS = {
  'percent.of': percentOf, 'percent.discount': discount, 'percent.raise': raise,
  'percent.ratio': ratio, 'percent.original': original, 'percent.twoStep': twoStep,
  'proportion.direct': direct, 'proportion.inverse': inverse, 'proportion.scale': scale,
  'speed.distance': distance, 'speed.time': time, 'speed.speed': speed,
  'speed.minutes': minutes, 'speed.meeting': meeting, 'speed.catchup': catchup,
  'price.total': total, 'price.change': change, 'price.cheaper': cheaper, 'price.mix': mix,
  'fraction.of': fractionOf, 'fraction.whole': fractionWhole, 'fraction.rest': fractionRest,
  'fraction.add': fractionAdd,
};

export const KINDS = {
  1: ['percent.of', 'percent.discount', 'proportion.direct', 'speed.distance', 'speed.time',
    'price.total', 'price.change', 'fraction.of'],
  2: ['percent.raise', 'percent.ratio', 'proportion.direct', 'proportion.inverse', 'speed.speed',
    'speed.minutes', 'price.cheaper', 'fraction.whole', 'fraction.rest'],
  3: ['percent.original', 'percent.twoStep', 'proportion.inverse', 'proportion.scale',
    'speed.meeting', 'speed.catchup', 'price.mix', 'fraction.add'],
};

export function generate(rng, level) {
  level = clampLevel(level);
  const kind = rng.pick(KINDS[level]);
  const made = MAKERS[kind](rng, level);
  const numeric = made.correct === undefined;
  return buildQuestion({
    section: SECTION, kind, level, rng,
    prompt: made.prompt,
    correct: numeric ? made.format(made.answer) : made.correct,
    wrong: numeric
      ? numericWrong(made.answer, made.wrong, { positive: true }).map(made.format)
      : made.wrongText,
    explanation: made.explanation,
    meta: numeric ? { answer: made.answer } : made.meta,
  });
}
