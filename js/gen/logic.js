// Logic: syllogisms ("which conclusion follows"), true / false / unknown,
// and ordering by comparisons.
// Syllogisms are not hand-written: a tiny model checker tries every way to
// populate three sets and keeps only conclusions whose status is the same
// with and without "existential import" (so no disputed cases).
import { t } from '../i18n.js';
import { buildQuestion, clampLevel, capitalize } from './core.js';
import { NONSENSE, NAMES, COMPARISONS, CONDITIONALS } from '../../data/logic-uk.js';

const SECTION = 'logic';
const L = 'gen.logic';

// Statements over terms 0, 1, 2 ---------------------------------------------
// A: all S are P · E: no S is P · I: some S are P · O: some S are not P

const TYPES = ['A', 'E', 'I', 'O'];
const CONTRA = { A: 'O', O: 'A', E: 'I', I: 'E' };

// model: 8-bit mask; bit r is set when the region r is inhabited, where
// region r contains the things that belong to term i iff bit i of r is set.
export function holds(st, model) {
  let some = false;
  for (let r = 0; r < 8; r++) {
    if (!((model >> r) & 1)) continue;
    const inS = (r >> st.s) & 1;
    const inP = (r >> st.p) & 1;
    if (st.type === 'A' && inS && !inP) return false;
    if (st.type === 'E' && inS && inP) return false;
    if (st.type === 'I' && inS && inP) some = true;
    if (st.type === 'O' && inS && !inP) some = true;
  }
  return st.type === 'A' || st.type === 'E' ? true : some;
}

function inhabited(term, model) {
  for (let r = 0; r < 8; r++) if (((model >> r) & 1) && ((r >> term) & 1)) return true;
  return false;
}

// 'true' | 'false' | 'unknown' | 'inconsistent' for the given semantics.
function statusIn(premises, conclusion, withImport) {
  let anyTrue = false;
  let anyFalse = false;
  for (let model = 1; model < 256; model++) {
    if (withImport && !(inhabited(0, model) && inhabited(1, model) && inhabited(2, model))) continue;
    if (!premises.every((p) => holds(p, model))) continue;
    if (holds(conclusion, model)) anyTrue = true;
    else anyFalse = true;
  }
  if (!anyTrue && !anyFalse) return 'inconsistent';
  if (anyTrue && anyFalse) return 'unknown';
  return anyTrue ? 'true' : 'false';
}

// Status that does not depend on existential import, or null when disputed.
export function status(premises, conclusion) {
  const a = statusIn(premises, conclusion, true);
  const b = statusIn(premises, conclusion, false);
  return a === b && a !== 'inconsistent' ? a : null;
}

const between = (x, y) => TYPES.flatMap((type) => [{ type, s: x, p: y }, { type, s: y, p: x }]);

// Every pair of premises (0–1, 1–2) with every conclusion about 0 and 2.
const TABLE = [];
for (const p1 of between(0, 1)) {
  for (const p2 of between(1, 2)) {
    // Disputed conclusions (status null) are never shown, neither as the
    // right answer nor as a distractor; contradictory premises drop out.
    const conclusions = between(0, 2)
      .map((c) => ({ c, status: status([p1, p2], c) }))
      .filter((x) => x.status !== null);
    if (conclusions.length) TABLE.push({ p1, p2, conclusions });
  }
}

const typesOf = (entry) => [entry.p1.type, entry.p2.type];
const LEVEL_FILTER = {
  1: (e) => typesOf(e).every((x) => x === 'A' || x === 'E'),
  2: (e) => typesOf(e).every((x) => x !== 'O') && typesOf(e).some((x) => x !== 'A'),
  3: (e) => typesOf(e).some((x) => x === 'I' || x === 'O'),
};
const CONCLUSION_TYPES = { 1: ['A', 'E'], 2: ['A', 'E', 'I'], 3: TYPES };

function say(st, words) {
  const s = words[st.s];
  const p = words[st.p];
  if (st.type === 'A') return t(`${L}.stmt.A`, { s: s.pl, p: p.pl });
  if (st.type === 'I') return t(`${L}.stmt.I`, { s: s.pl, p: p.pl });
  if (st.type === 'E') return t(`${L}.stmt.E`, { s: s.one, p: p.ins });
  return t(`${L}.stmt.O`, { s: s.pl, p: p.insPl });
}

function reason(c, words) {
  const s = words[c.s];
  const p = words[c.p];
  const m = words[1];
  if (c.type === 'A') return t(`${L}.reason.A`, { s: s.pl, m: m.pl, p: p.pl });
  if (c.type === 'E') return t(`${L}.reason.E`, { m: m.pl });
  if (c.type === 'I') return t(`${L}.reason.I`, { s: s.one, p: p.ins });
  return t(`${L}.reason.O`, { s: s.one, p: p.ins });
}

function premisesText(rng, entry, words) {
  const lines = [say(entry.p1, words), say(entry.p2, words)];
  return (rng.chance(0.5) ? lines : lines.reverse()).join('\n');
}

// Which conclusion necessarily follows? -------------------------------------

function syllogism(rng, level) {
  const usable = TABLE.filter((e) => LEVEL_FILTER[level](e)
    && e.conclusions.some((x) => x.status === 'true')
    && e.conclusions.filter((x) => x.status !== 'true').length >= 3);
  const entry = rng.pick(usable);
  const words = rng.sample(NONSENSE, 3);
  const right = rng.pick(entry.conclusions.filter((x) => x.status === 'true'));
  const others = rng.shuffle(entry.conclusions.filter((x) => x.status !== 'true'));
  const correct = say(right.c, words);
  return buildQuestion({
    section: SECTION, kind: 'syllogism', level, rng,
    prompt: `${premisesText(rng, entry, words)}\n${t(`${L}.syllogism.prompt`)}`,
    correct,
    wrong: others.map((x) => say(x.c, words)),
    explanation: t(`${L}.syllogism.explain`, { c: correct, reason: reason(right.c, words) }),
    meta: { premises: [entry.p1, entry.p2], conclusion: right.c },
  });
}

// True / false / unknown ------------------------------------------------------

const STATUSES = ['true', 'false', 'unknown'];
const verdicts = () => STATUSES.map((s) => t(`${L}.verdict.${s}`));

function truthPrompt(premises, conclusion) {
  return `${premises}\n${t(`${L}.truth.conclusion`, { c: conclusion })}\n${t(`${L}.truth.prompt`)}`;
}

function truthSyllogism(rng, level) {
  const rows = [];
  for (const e of TABLE) {
    if (!LEVEL_FILTER[level](e)) continue;
    for (const x of e.conclusions) {
      if (CONCLUSION_TYPES[level].includes(x.c.type)) rows.push({ entry: e, c: x.c, status: x.status });
    }
  }
  const wanted = rng.pick(STATUSES.filter((s) => rows.some((r) => r.status === s)));
  const row = rng.pick(rows.filter((r) => r.status === wanted));
  const words = rng.sample(NONSENSE, 3);
  let why;
  if (wanted === 'true') why = reason(row.c, words);
  else if (wanted === 'false') {
    why = t(`${L}.truth.whyFalse`, { c: say({ ...row.c, type: CONTRA[row.c.type] }, words) });
  } else why = t(`${L}.truth.whyUnknown`);
  return buildQuestion({
    section: SECTION, kind: 'truth', level, rng,
    prompt: truthPrompt(premisesText(rng, row.entry, words), say(row.c, words)),
    correct: t(`${L}.verdict.${wanted}`),
    fixedOptions: verdicts(),
    explanation: `${t(`${L}.verdict.${wanted}`)}. ${why}`,
    meta: { premises: [row.entry.p1, row.entry.p2], conclusion: row.c, status: wanted },
  });
}

// fact + conclusion → status, for "if p then q".
const CONDITIONAL_FORMS = [
  { id: 'mp', fact: 'p', concl: 'q', status: 'true', level: 1 },
  { id: 'mpFalse', fact: 'p', concl: 'nq', status: 'false', level: 1 },
  { id: 'ac', fact: 'q', concl: 'p', status: 'unknown', level: 1 },
  { id: 'mt', fact: 'nq', concl: 'np', status: 'true', level: 2 },
  { id: 'mtFalse', fact: 'nq', concl: 'p', status: 'false', level: 2 },
  { id: 'da', fact: 'np', concl: 'nq', status: 'unknown', level: 2 },
];

function truthConditional(rng, level) {
  const forms = CONDITIONAL_FORMS.filter((f) => f.level <= level);
  const wanted = rng.pick(STATUSES);
  const form = rng.pick(forms.filter((f) => f.status === wanted));
  const item = rng.pick(CONDITIONALS);
  const premises = t(`${L}.cond.premises`, { p: item.p, q: item.q, fact: item[form.fact] });
  return buildQuestion({
    section: SECTION, kind: 'truth', level, rng,
    prompt: truthPrompt(premises, `${capitalize(item[form.concl])}.`),
    correct: t(`${L}.verdict.${wanted}`),
    fixedOptions: verdicts(),
    explanation: `${t(`${L}.verdict.${wanted}`)}. ${t(`${L}.cond.explain.${form.id}`, item)}`,
    meta: { form: form.id, status: wanted },
  });
}

function truth(rng, level) {
  return rng.chance(0.4) ? truthConditional(rng, level) : truthSyllogism(rng, level);
}

// Ordering by comparisons -----------------------------------------------------

function order(rng, level) {
  const n = level + 2;
  const names = rng.sample(NAMES, n); // names[0] is "the most", names[n-1] "the least"
  const cmp = rng.pick(COMPARISONS);
  let pairs = names.slice(1).map((_, i) => [i, i + 1]);
  const lines = pairs.map(([hi, lo]) => (level > 1 && rng.chance(0.5)
    ? t(`${L}.order.stmt`, { a: names[lo], word: cmp.less, b: names[hi] })
    : t(`${L}.order.stmt`, { a: names[hi], word: cmp.more, b: names[lo] })));
  let shown = lines;
  if (level > 1) {
    const idx = rng.shuffle(lines.map((_, i) => i));
    shown = idx.map((i) => lines[i]);
    pairs = idx.map((i) => pairs[i]);
  }
  const ask = rng.pick(n % 2 && level === 3 ? ['most', 'least', 'middle'] : ['most', 'least']);
  const answerAt = { most: 0, least: n - 1, middle: (n - 1) / 2 }[ask];
  const correct = names[answerAt];
  return buildQuestion({
    section: SECTION, kind: 'order', level, rng,
    prompt: `${shown.join('\n')}\n${cmp[ask]}`,
    correct,
    wrong: names.filter((x) => x !== correct),
    count: n,
    explanation: t(`${L}.order.explain`, { scale: cmp.scale, list: names.join(', '), answer: correct }),
    meta: { names, pairs, ask },
  });
}

const MAKERS = { syllogism, truth, order };

export const KINDS = {
  1: ['syllogism', 'truth', 'order'],
  2: ['syllogism', 'truth', 'order'],
  3: ['syllogism', 'truth', 'order'],
};

export function generate(rng, level) {
  level = clampLevel(level);
  return MAKERS[rng.pick(KINDS[level])](rng, level);
}
