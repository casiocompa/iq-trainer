// Shared pieces of the question generators.
//
// Question interface (every section, including matrices in session 5):
//   {
//     id,           // `${section}:${level}:${seed}` — stable for a given seed
//     section,      // id from js/catalog.js: 'series' | 'arithmetic' | …
//     kind,         // sub-type inside the section, e.g. 'geom', 'percent.of'
//     level,        // 1 | 2 | 3
//     prompt,       // text, lines separated by '\n'
//     options,      // string[], all different
//     answerIndex,  // index of the only correct option
//     explanation,  // text shown in training mode
//     seed,         // uint32: createQuestion(section, level, seed) rebuilds it
//     meta,         // optional data for tests (raw numbers, order, …)
//     figure,       // optional picture; then the options are pictures too.
//                   // Matrices: { type: 'matrix', frame, cells[8], choices[8] }
//                   // — choices[i] is the cell drawn for options[i], and
//                   // options[i] is its key (cellKey), not a text to show.
//                   // Drawn by js/render/matrixSvg.js.
//   }
// A generator module exports generate(rng, level) → question and KINDS.
// Generators never call Math.random(): everything comes from the rng.
import { t, has } from '../i18n.js';

export const LEVELS = [1, 2, 3];

export function clampLevel(level) {
  return LEVELS.includes(level) ? level : 1;
}

// Number as text: a real minus sign instead of a hyphen.
export function fmt(n) {
  return String(n).replace('-', '−');
}

// "+ 5", "− 3", "× 2", ": 2" — an operation applied to the previous number.
export function op(sign, n) {
  return `${sign} ${fmt(Math.abs(n))}`;
}

// Text variants live in i18n as <base>.v1, <base>.v2, …
const variantCounts = new Map();
export function variantCount(base) {
  if (!variantCounts.has(base)) {
    let n = 0;
    while (has(`${base}.v${n + 1}`)) n++;
    variantCounts.set(base, n);
  }
  return variantCounts.get(base);
}

export function tv(rng, base, params) {
  const n = variantCount(base);
  if (!n) return t(base, params);
  return t(`${base}.v${rng.int(1, n)}`, params);
}

// Ukrainian plural: forms 'one|few|many' → 1 one, 2 few, 5 many, 21 one
// (see gen.forms in i18n/uk.js).
export function plural(n, forms) {
  const [one, few, many] = forms.split('|');
  const k = Math.abs(n) % 100;
  const d = k % 10;
  if (k > 10 && k < 20) return many;
  if (d === 1) return one;
  if (d >= 2 && d <= 4) return few;
  return many;
}

// tp('gen.forms.day', 3) → the number with the right form of the noun
export function tp(key, n) {
  return `${fmt(n)} ${plural(n, t(key))}`;
}

export function capitalize(text) {
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

export function gcd(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

// Reduced fraction as text: frac(6, 8) → "3/4", frac(4, 2) → "2".
export function frac(num, den) {
  const g = gcd(num, den) || 1;
  const n = num / g;
  const d = den / g;
  return d === 1 ? fmt(n) : `${fmt(n)}/${d}`;
}

// Builds the question: removes duplicate and wrong-equals-right distractors,
// keeps the first `count - 1` of them (they are listed most plausible first),
// shuffles the options and records where the right one landed.
export function buildQuestion({
  section, kind, level, rng, prompt, correct, wrong, explanation,
  count = 4, shuffle = true, fixedOptions = null, meta = null,
}) {
  let options;
  let answerIndex;
  if (fixedOptions) {
    options = fixedOptions.slice();
    answerIndex = options.indexOf(correct);
  } else {
    const seen = new Set([correct]);
    const picked = [];
    for (const w of wrong) {
      if (picked.length === count - 1) break;
      if (seen.has(w)) continue;
      seen.add(w);
      picked.push(w);
    }
    if (picked.length < count - 1) {
      throw new Error(`${section}/${kind}: only ${picked.length} distractors for seed ${rng.seed}`);
    }
    options = [correct, ...picked];
    if (shuffle) options = rng.shuffle(options);
    answerIndex = options.indexOf(correct);
  }
  if (answerIndex < 0) throw new Error(`${section}/${kind}: correct option is missing`);
  const question = {
    id: `${section}:${level}:${rng.seed}`,
    section,
    kind,
    level,
    prompt,
    options,
    answerIndex,
    explanation,
    seed: rng.seed,
  };
  if (meta) question.meta = meta;
  return question;
}

// Numeric distractors: the given candidates (typical mistakes) first, then
// near misses around the answer, so there are always enough of them.
export function numericWrong(answer, candidates, { positive = false, integer = true } = {}) {
  const near = [1, -1, 2, -2, 10, -10, 3, -3, 5, -5, 4, 6, 7, 8, 9, 11, 12].map((k) => answer + k);
  return [...candidates, ...near].filter((n) =>
    Number.isFinite(n) && n !== answer && (!integer || Number.isInteger(n)) && (!positive || n > 0));
}
