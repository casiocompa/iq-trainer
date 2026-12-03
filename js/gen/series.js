// Number series: "continue the row". Kinds follow plan §2: arithmetic,
// geometric, alternating operations, squares, Fibonacci-like, two series
// interleaved — plus harder relatives on levels 2 and 3.
// Distractors are typical mistakes (wrong rule, off-by-one step), not noise.
import { t } from '../i18n.js';
import { buildQuestion, numericWrong, clampLevel, fmt, op } from './core.js';

const SECTION = 'series';
const E = 'gen.series.explain';

const last = (a) => a[a.length - 1];
const prev = (a) => a[a.length - 2];
const list = (a) => a.map(fmt).join(', ');

function arith(rng, level) {
  const d = level === 1 ? rng.int(2, 9) : rng.int(6, 19);
  const start = rng.int(1, level === 1 ? 30 : 60);
  const terms = Array.from({ length: 5 }, (_, i) => start + i * d);
  const answer = last(terms) + d;
  return {
    terms, answer,
    wrong: [answer + d, answer + 1, answer - 1, last(terms) + d * 2 - 1],
    explanation: t(`${E}.arith`, { d, last: fmt(last(terms)), answer: fmt(answer) }),
  };
}

function arithDown(rng, level) {
  const d = level === 1 ? rng.int(2, 9) : rng.int(6, 15);
  const start = d * 6 + rng.int(1, 15);
  const terms = Array.from({ length: 5 }, (_, i) => start - i * d);
  const answer = last(terms) - d;
  return {
    terms, answer,
    wrong: [last(terms) + d, answer - 1, answer + 1, answer - d],
    explanation: t(`${E}.arithDown`, { d, last: fmt(last(terms)), answer: fmt(answer) }),
  };
}

function geom(rng, level) {
  const q = level === 1 ? rng.pick([2, 2, 3]) : rng.pick([2, 3, 4]);
  const start = rng.int(1, q === 2 ? 9 : 5);
  const terms = Array.from({ length: q === 4 ? 4 : 5 }, (_, i) => start * q ** i);
  const answer = last(terms) * q;
  return {
    terms, answer,
    wrong: [last(terms) * 2 - prev(terms), last(terms) * (q + 1), answer - q, answer + q, last(terms) + q],
    explanation: t(`${E}.geom`, { q, last: fmt(last(terms)), answer: fmt(answer) }),
  };
}

function geomDown(rng) {
  const q = rng.pick([2, 2, 3]);
  const end = rng.int(1, 6);
  const terms = Array.from({ length: 5 }, (_, i) => end * q ** (5 - i));
  const answer = end;
  return {
    terms, answer,
    wrong: [last(terms) - q, answer * q + 1, answer + q, answer * 2 + 1, last(terms) - 1],
    positive: true,
    explanation: t(`${E}.geomDown`, { q, last: fmt(last(terms)), answer: fmt(answer) }),
  };
}

// Differences grow by a constant: +2, +4, +6, …
function growing(rng, level) {
  const step = level === 2 ? rng.int(1, 2) : rng.int(2, 4);
  const first = rng.int(1, 4);
  const terms = [rng.int(1, 10)];
  const diffs = [];
  for (let i = 0; i < 5; i++) {
    diffs.push(first + i * step);
    terms.push(last(terms) + diffs[i]);
  }
  const nd = first + 5 * step;
  const answer = last(terms) + nd;
  return {
    terms, answer,
    wrong: [last(terms) + last(diffs), answer + step, answer + 1, answer - 1],
    explanation: t(`${E}.growing`, {
      step, diffs: diffs.map((x) => op('+', x)).join(', '), nd,
      last: fmt(last(terms)), answer: fmt(answer),
    }),
  };
}

// Two operations take turns: +a, −b, +a, −b, …
function alt(rng) {
  const a = rng.int(3, 9);
  const b = rng.int(1, a - 1);
  const terms = [rng.int(2, 15)];
  const shown = rng.pick([5, 6]);
  for (let i = 1; i < shown; i++) terms.push(last(terms) + (i % 2 ? a : -b));
  const plusNext = shown % 2 === 1;
  const answer = last(terms) + (plusNext ? a : -b);
  return {
    terms, answer,
    wrong: [last(terms) + (plusNext ? -b : a), last(terms) + (plusNext ? b : -a), answer + 1, answer - 1],
    explanation: t(`${E}.alt`, {
      op1: op('+', a), op2: op('−', b), next: plusNext ? op('+', a) : op('−', b),
      last: fmt(last(terms)), answer: fmt(answer),
    }),
  };
}

// ×q, +c, ×q, +c, …
function altMulAdd(rng) {
  const q = rng.pick([2, 2, 3]);
  const c = rng.int(1, 5);
  const terms = [rng.int(1, 4)];
  const shown = rng.pick([5, 6]);
  for (let i = 1; i < shown; i++) terms.push(i % 2 ? last(terms) * q : last(terms) + c);
  const mulNext = shown % 2 === 1;
  const answer = mulNext ? last(terms) * q : last(terms) + c;
  return {
    terms, answer,
    wrong: [mulNext ? last(terms) + c : last(terms) * q, last(terms) * 2 - prev(terms), answer + c, answer - 1, answer + 1],
    explanation: t(`${E}.alt`, {
      op1: op('×', q), op2: op('+', c), next: mulNext ? op('×', q) : op('+', c),
      last: fmt(last(terms)), answer: fmt(answer),
    }),
  };
}

// n² (level 1) or n² + c (level 2); power 3 gives cubes (level 3).
function powers(rng, level, power) {
  const shift = power === 3 || level > 1;
  const n0 = rng.int(1, power === 3 ? 2 : (shift ? 3 : 6));
  let c = 0;
  if (shift) {
    c = rng.int(1, 5) * (rng.chance(0.5) ? 1 : -1);
    if (n0 ** power + c < 1) c = -c;
  }
  const count = 5;
  const terms = Array.from({ length: count }, (_, i) => (n0 + i) ** power + c);
  const n = n0 + count;
  const answer = n ** power + c;
  const lastDiff = last(terms) - prev(terms);
  const name = power === 3 ? 'cubes' : 'squares';
  const key = c === 0 ? name : (c > 0 ? `${name}Plus` : `${name}Minus`);
  return {
    terms, answer,
    wrong: [last(terms) + lastDiff, last(terms) + lastDiff + (power === 3 ? 6 : 1), n ** power - c, (n + 1) ** power + c, answer + 2, answer - 2],
    explanation: t(`${E}.${key}`, {
      from: n0, to: n - 1, n, c: Math.abs(c), answer: fmt(answer),
      bases: Array.from({ length: count }, (_, i) => n0 + i).join(', '),
    }),
  };
}

const squares = (rng, level) => powers(rng, level, 2);
const cubes = (rng, level) => powers(rng, level, 3);

function fib(rng, level) {
  const max = level === 1 ? 5 : 9;
  const terms = [rng.int(1, max), rng.int(1, max)];
  if (level > 1 && terms[0] === terms[1]) terms[1] += 2;
  while (terms.length < 6) terms.push(last(terms) + prev(terms));
  const answer = last(terms) + prev(terms);
  return {
    terms, answer,
    wrong: [last(terms) * 2 - prev(terms), last(terms) * 2, answer + 1, answer - 1, answer + 2],
    explanation: t(`${E}.fib`, { a: fmt(prev(terms)), b: fmt(last(terms)), answer: fmt(answer) }),
  };
}

function trib(rng) {
  const terms = [rng.int(1, 3), rng.int(1, 4), rng.int(2, 5)];
  while (terms.length < 6) terms.push(terms.slice(-3).reduce((s, x) => s + x, 0));
  const [a, b, c] = terms.slice(-3);
  const answer = a + b + c;
  return {
    terms, answer,
    wrong: [b + c, c * 2, c * 2 - b, answer + 1, answer - 1],
    explanation: t(`${E}.trib`, { a: fmt(a), b: fmt(b), c: fmt(c), answer: fmt(answer) }),
  };
}

// Two independent series on odd and even places.
function interleaved(rng, level) {
  const d1 = rng.int(2, 6);
  const s1 = { start: rng.int(1, 12), next: (x) => x + d1, rule: op('+', d1) };
  let s2;
  if (level === 3 && rng.chance(0.6)) {
    const q = rng.pick([2, 3]);
    s2 = { start: rng.int(1, 3), next: (x) => x * q, rule: op('×', q) };
  } else if (rng.chance(0.5)) {
    let d2 = rng.int(2, 7);
    if (d2 === d1) d2 += 1;
    s2 = { start: rng.int(20, 40), next: (x) => x + d2, rule: op('+', d2) };
  } else {
    const d2 = rng.int(2, 6);
    s2 = { start: rng.int(40, 60), next: (x) => x - d2, rule: op('−', d2) };
  }
  const shown = rng.pick([6, 7]);
  const a = [s1.start];
  const b = [s2.start];
  while (a.length < 5) a.push(s1.next(last(a)));
  while (b.length < 5) b.push(s2.next(last(b)));
  const terms = Array.from({ length: shown }, (_, i) => (i % 2 ? b : a)[i >> 1]);
  const own = shown % 2 ? b : a; // series of the missing place
  const other = shown % 2 ? a : b;
  const k = shown >> 1;
  const answer = own[k];
  const half = (s) => list(s.slice(0, Math.ceil((shown - (s === b ? 1 : 0)) / 2)));
  return {
    terms, answer,
    wrong: [other[other === a ? k + 1 : k], last(terms) * 2 - prev(terms), own[k + 1] !== undefined ? own[k + 1] : answer + 2, last(terms) + (answer - own[k - 1]), answer + 1, answer - 1],
    explanation: t(`${E}.interleaved`, {
      s1: half(a), rule1: s1.rule, s2: half(b), rule2: s2.rule,
      which: t(`gen.series.which.${shown % 2 ? 'second' : 'first'}`),
      prev: fmt(own[k - 1]), rule: (shown % 2 ? s2 : s1).rule, answer: fmt(answer),
    }),
  };
}

// Differences are multiplied by q: +2, +4, +8, …
function diffGeom(rng) {
  const q = rng.pick([2, 2, 3]);
  const first = rng.int(1, 3);
  const terms = [rng.int(1, 6)];
  const diffs = [];
  for (let i = 0; i < 4; i++) {
    diffs.push(first * q ** i);
    terms.push(last(terms) + diffs[i]);
  }
  const nd = first * q ** 4;
  const answer = last(terms) + nd;
  return {
    terms, answer,
    wrong: [last(terms) + last(diffs), last(terms) + last(diffs) * 2 - prev(diffs), last(terms) * q, answer + q, answer - 1],
    explanation: t(`${E}.diffGeom`, {
      q, diffs: diffs.map((x) => op('+', x)).join(', '), nd,
      last: fmt(last(terms)), answer: fmt(answer),
    }),
  };
}

// x → x × q + c
function mulAdd(rng) {
  const q = rng.pick([2, 2, 3]);
  const c = rng.pick([-2, -1, 1, 2, 3]);
  const terms = [c < 0 ? rng.int(3, 5) : rng.int(1, 4)];
  while (terms.length < 5) terms.push(last(terms) * q + c);
  const answer = last(terms) * q + c;
  return {
    terms, answer,
    wrong: [last(terms) * q, last(terms) * q - c, last(terms) * 2 - prev(terms), answer + 1, answer - 1],
    explanation: t(`${E}.${c > 0 ? 'mulAddPlus' : 'mulAddMinus'}`, {
      q, c: Math.abs(c), last: fmt(last(terms)), answer: fmt(answer),
    }),
  };
}

const MAKERS = { arith, arithDown, geom, geomDown, growing, alt, altMulAdd, squares, cubes, fib, trib, interleaved, diffGeom, mulAdd };

export const KINDS = {
  1: ['arith', 'arithDown', 'geom', 'squares', 'fib'],
  2: ['arith', 'geom', 'geomDown', 'growing', 'alt', 'squares', 'fib', 'interleaved'],
  3: ['altMulAdd', 'growing', 'cubes', 'trib', 'interleaved', 'diffGeom', 'mulAdd'],
};

export function generate(rng, level) {
  level = clampLevel(level);
  const kind = rng.pick(KINDS[level]);
  const made = MAKERS[kind](rng, level);
  return buildQuestion({
    section: SECTION, kind, level, rng,
    prompt: `${t('gen.series.prompt')}\n${list(made.terms)}, ?`,
    correct: fmt(made.answer),
    wrong: numericWrong(made.answer, made.wrong, { positive: !!made.positive }).map(fmt),
    explanation: made.explanation,
    meta: { terms: made.terms, answer: made.answer },
  });
}
