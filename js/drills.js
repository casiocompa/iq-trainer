// Attention and memory exercises (plan §2): Schulte tables, the
// proofreading test and "10 words". Pure logic without DOM, like
// js/session.js: grids come from a seed, taps and answers are plain
// functions, and every finished exercise becomes a history record that
// js/session.js stores with addToHistory().
//
// Record of an exercise (kind: 'drill'), on top of the fields every history
// record has (id, mode, section, finishedAt, correct, total, percent,
// bySection, items, answers, mistakes):
//   schulte — elapsedMs, errors
//   proof   — targets, marks[], scanned, hits, missed, falseMarks, speed
//   words   — words[], trials[[indexes recalled]…], counts[], intrusions[]
import { createRng, hashSeed } from './rng.js';
import { MEMORY_WORDS } from '../data/memory-uk.js';
import { ALPHABET, TARGET_POOL, TWINS, LATIN_LOOKALIKES } from '../data/letters-uk.js';

export const DRILLS = [
  { id: 'schulte', section: 'attention' },
  { id: 'proof', section: 'attention' },
  { id: 'words', section: 'memory' },
];

export function drillInfo(id) {
  return DRILLS.find((d) => d.id === id) || null;
}

export function drillsOf(section) {
  return DRILLS.filter((d) => d.section === section);
}

function baseRecord(mode, seed, startedAt, finishedAt, correct, total) {
  const section = drillInfo(mode).section;
  return {
    id: `${mode}-${finishedAt.toString(36)}-${(seed >>> 0).toString(36)}`,
    kind: 'drill',
    mode,
    section,
    level: null,
    seed,
    startedAt,
    finishedAt,
    elapsedMs: Math.max(0, finishedAt - startedAt),
    limitMs: null,
    timedOut: false,
    correct,
    total,
    wrong: total - correct,
    skipped: 0,
    percent: total ? Math.round((correct / total) * 100) : 0,
    bySection: { [section]: { correct, total } },
    items: [],
    answers: [],
    mistakes: [],
  };
}

// ---- Schulte table ------------------------------------------------------------
// Numbers 1…size² shuffled into a size×size grid; tap them in order.

export const SCHULTE_SIZE = 5;

export function schulteGrid(seed, size = SCHULTE_SIZE) {
  const rng = createRng(hashSeed(`schulte:${seed}`));
  return rng.shuffle(Array.from({ length: size * size }, (_, i) => i + 1));
}

export function createSchulte(seed, now = Date.now(), size = SCHULTE_SIZE) {
  return { seed, size, grid: schulteGrid(seed, size), next: 1, errors: 0, startedAt: now, finishedAt: null };
}

// A tap on a number: right → next number; wrong → one more error.
// Returns { state, ok, done }.
export function schulteTap(state, value, now = Date.now()) {
  if (state.finishedAt !== null) return { state, ok: false, done: true };
  if (value !== state.next) return { state: { ...state, errors: state.errors + 1 }, ok: false, done: false };
  const last = state.size * state.size;
  const done = value === last;
  return {
    state: { ...state, next: value + 1, finishedAt: done ? now : null },
    ok: true,
    done,
  };
}

// Accuracy: right taps among all taps.
export function schulteRecord(state) {
  const n = state.size * state.size;
  const finishedAt = state.finishedAt ?? Date.now();
  return {
    ...baseRecord('schulte', state.seed, state.startedAt, finishedAt, n, n + state.errors),
    size: state.size,
    errors: state.errors,
  };
}

// The best (shortest) Schulte time in the history, or null.
export function schulteBest(history, exceptId = null) {
  const times = (history || [])
    .filter((r) => r.mode === 'schulte' && r.id !== exceptId && Number.isFinite(r.elapsedMs))
    .map((r) => r.elapsedMs);
  return times.length ? Math.min(...times) : null;
}

// ---- Proofreading test (Bourdon) --------------------------------------------------
// A grid of Ukrainian letters; mark every target letter in 2 minutes.

export const PROOF_MS = 2 * 60 * 1000;
export const PROOF_COLS = 7;
export const PROOF_ROWS = 30;
export { ALPHABET };
const TARGET_RATE = 0.16;
const TWIN_RATE = 0.25;

export function proofGrid(seed, { rows = PROOF_ROWS, cols = PROOF_COLS, targets = 2 } = {}) {
  const rng = createRng(hashSeed(`proof:${seed}`));
  const goal = rng.sample(TARGET_POOL, targets);
  const twins = [...new Set(goal.flatMap((g) => (TWINS[g] || '').split('')))].filter((l) => !goal.includes(l));
  const others = ALPHABET.filter((l) => !goal.includes(l));
  const letters = [];
  for (let i = 0; i < rows * cols; i++) {
    if (rng.chance(TARGET_RATE)) letters.push(rng.pick(goal));
    else if (twins.length && rng.chance(TWIN_RATE)) letters.push(rng.pick(twins));
    else letters.push(rng.pick(others));
  }
  return { seed, rows, cols, targets: goal, letters };
}

export function isTarget(grid, index) {
  return grid.targets.includes(grid.letters[index]);
}

// Tapping a cell marks it; tapping again removes the mark.
export function toggleMark(marks, index) {
  return marks.includes(index) ? marks.filter((i) => i !== index) : [...marks, index].sort((a, b) => a - b);
}

// Counts: how much was scanned and how well.
//   complete = true → the user said "done": the whole grid counts as scanned;
//   otherwise (time ran out) scanned ends with the row of the last mark.
//   accuracy = hits / (hits + missed + false marks)
//   speed    = scanned letters per minute
export function proofScore(grid, marks, elapsedMs, complete) {
  const n = grid.letters.length;
  const last = marks.length ? Math.max(...marks) : -1;
  const scanned = complete ? n : Math.min(n, last < 0 ? 0 : (Math.floor(last / grid.cols) + 1) * grid.cols);
  let hits = 0;
  let falseMarks = 0;
  let targetsSeen = 0;
  for (let i = 0; i < scanned; i++) {
    const target = isTarget(grid, i);
    if (target) targetsSeen += 1;
    if (marks.includes(i)) {
      if (target) hits += 1;
      else falseMarks += 1;
    }
  }
  const missed = targetsSeen - hits;
  const denom = hits + missed + falseMarks;
  const minutes = Math.max(elapsedMs, 1000) / 60000;
  return {
    scanned,
    targetsSeen,
    hits,
    missed,
    falseMarks,
    accuracy: denom ? Math.round((hits / denom) * 100) : 0,
    speed: Math.round(scanned / minutes),
  };
}

export function proofRecord(grid, marks, startedAt, finishedAt, complete) {
  const elapsedMs = Math.min(PROOF_MS, Math.max(0, finishedAt - startedAt));
  const s = proofScore(grid, marks, elapsedMs, complete);
  const total = s.hits + s.missed + s.falseMarks;
  return {
    ...baseRecord('proof', grid.seed, startedAt, startedAt + elapsedMs, s.hits, total),
    finishedAt,
    limitMs: PROOF_MS,
    timedOut: !complete,
    percent: s.accuracy,
    targets: grid.targets,
    marks,
    ...s,
  };
}

// ---- 10 words (Luria) ---------------------------------------------------------------
// The list is shown for 30 s, then the user types what they remember;
// three trials in a row with the same list.

export const WORDS_COUNT = 10;
export const WORDS_SHOW_MS = 30 * 1000;
export const WORDS_TRIALS = 3;

export function memoryWords(seed, count = WORDS_COUNT, bank = MEMORY_WORDS) {
  return createRng(hashSeed(`words:${seed}`)).sample(bank, count);
}

// Case, spaces and apostrophes (' ’ ʼ ` ‘) do not matter; Latin letters
// that look like Cyrillic ones (a typo from the other keyboard) are mapped.
const APOSTROPHES = /['’ʼ`‘´]/g;

export function normalizeWord(text) {
  return String(text || '')
    .toLocaleLowerCase('uk')
    .replace(APOSTROPHES, '')
    .replace(/[a-z]/g, (ch) => LATIN_LOOKALIKES[ch] || ch)
    .replace(/[^\p{L}]+/gu, '');
}

// Index of the typed word in the list, or -1.
export function matchWord(input, words) {
  const key = normalizeWord(input);
  if (!key) return -1;
  return words.findIndex((w) => normalizeWord(w) === key);
}

// Adds one typed answer to a trial { recalled: [indexes], intrusions: [texts] }.
// Returns { trial, result } with result 'hit' | 'repeat' | 'miss' | 'empty'.
export function addRecall(trial, input, words) {
  const key = normalizeWord(input);
  if (!key) return { trial, result: 'empty' };
  const index = matchWord(input, words);
  if (index >= 0) {
    if (trial.recalled.includes(index)) return { trial, result: 'repeat', index };
    return { trial: { ...trial, recalled: [...trial.recalled, index] }, result: 'hit', index };
  }
  if (trial.intrusions.some((x) => normalizeWord(x) === key)) return { trial, result: 'repeat' };
  return { trial: { ...trial, intrusions: [...trial.intrusions, String(input).trim()] }, result: 'miss' };
}

export function emptyTrial() {
  return { recalled: [], intrusions: [] };
}

// trials: [{recalled, intrusions}, …]. correct = words recalled over all
// trials, total = 10 × trials.
export function wordsRecord(seed, words, trials, startedAt, finishedAt) {
  const counts = trials.map((tr) => tr.recalled.length);
  const correct = counts.reduce((a, b) => a + b, 0);
  return {
    ...baseRecord('words', seed, startedAt, finishedAt, correct, words.length * trials.length),
    words,
    trials: trials.map((tr) => tr.recalled.slice()),
    intrusions: trials.map((tr) => tr.intrusions.slice()),
    counts,
  };
}
