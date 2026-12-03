// Attempts of every mode (plan §3): building the question set, the timer,
// answers, skipping and coming back, scoring, the unfinished attempt and the
// history in the store. Pure functions without DOM, so tests can drive them
// with their own clock (`now`) and their own store.
//
// An attempt keeps only references to its questions ({section, level, seed});
// createQuestion() rebuilds every question from them, so a saved attempt is
// small and the same attempt always shows the same questions.
//
// Timer: time is measured with Date.now(), never by counting ticks.
//   elapsed = elapsedMs + (now − runningSince) × timeScale
// While the page lives the clock runs, also when the app is minimised (iOS
// stops timers then, but the next tick catches up). A saved attempt is
// stored paused (runningSince = null): a page that was closed or reloaded
// continues from the last saved moment. timeScale > 1 is the debug mode
// with an accelerated clock (#/attempt/kot?speed=30).
import { createRng, hashSeed, randomSeed } from './rng.js';
import { createQuestion } from './gen/index.js';
import { MODES } from './catalog.js';

// KOT mix (plan session 6): 50 questions.
export const KOT_MIX = { series: 12, arithmetic: 12, logic: 10, verbal: 10, matrices: 6 };
export const EXAM_SECTIONS = Object.keys(KOT_MIX);
export const TRAINING_COUNT = 10;
export const WARMUP_COUNT = 10;
export const HISTORY_LIMIT = 200;

// Timer colours (plan): yellow from 2 minutes left, red from 30 seconds.
export const WARN_MS = 2 * 60 * 1000;
export const DANGER_MS = 30 * 1000;

const MINUTE = 60 * 1000;

export function modeInfo(mode) {
  return MODES.find((m) => m.id === mode) || null;
}

export function limitFor(mode) {
  const info = modeInfo(mode);
  return info && info.minutes ? info.minutes * MINUTE : null;
}

// Level of the i-th of n questions of one section: thirds from easy to hard.
export function levelFor(i, n) {
  return Math.min(3, 1 + Math.floor((3 * i) / n));
}

function questionKey(q) {
  return `${q.section}|${q.prompt}|${q.options.join('|')}`;
}

// Picks a seed for each wanted {section, level} so that no two questions of
// the set look the same. Same seed → same set.
function pickSeeds(wanted, seed) {
  const seen = new Set();
  return wanted.map(({ section, level }, i) => {
    for (let k = 0; ; k++) {
      const itemSeed = hashSeed(`${seed}:${i}:${k}`);
      const key = questionKey(createQuestion(section, level, itemSeed));
      if (!seen.has(key) || k >= 20) {
        seen.add(key);
        return { section, level, seed: itemSeed };
      }
    }
  });
}

// Mixed exam: every section split into thirds by level, the whole set ordered
// from easy to hard (as in a Wonderlic-type test), shuffled inside a level.
function mixedSet(mix, rng) {
  const wanted = [];
  for (const [section, n] of Object.entries(mix)) {
    for (let i = 0; i < n; i++) wanted.push({ section, level: levelFor(i, n) });
  }
  const byLevel = [1, 2, 3].map((level) => rng.shuffle(wanted.filter((w) => w.level === level)));
  return byLevel.flat();
}

// Sections ordered from weakest to strongest by the answers in the history.
// A section never tried counts as 50 %, so it comes before strong ones.
export function sectionAccuracy(history) {
  // No prototype: a key like "__proto__" from an imported record finds nothing.
  const acc = Object.create(null);
  EXAM_SECTIONS.forEach((s) => { acc[s] = { correct: 0, total: 0 }; });
  for (const record of history || []) {
    if (!record || typeof record !== 'object') continue;
    for (const [s, v] of Object.entries(record.bySection || {})) {
      if (!acc[s] || !v || typeof v !== 'object') continue;
      acc[s].correct += Number(v.correct) || 0;
      acc[s].total += Number(v.total) || 0;
    }
  }
  return acc;
}

export function weakSections(history, n = 3) {
  const acc = sectionAccuracy(history);
  const rate = (s) => (acc[s].total ? acc[s].correct / acc[s].total : 0.5);
  return EXAM_SECTIONS
    .map((s, i) => ({ s, r: rate(s), i }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .slice(0, n)
    .map((x) => x.s);
}

// The question set of a mode: [{section, level, seed}].
//   kot       — KOT_MIX, levels by thirds, easy → hard
//   matrices  — 30 matrices, 10 per level, easy → hard
//   training  — TRAINING_COUNT questions of one section and level
//   warmup    — WARMUP_COUNT questions from the weakest sections, level 2
export function buildSet(mode, seed, { section = null, level = 1, history = [] } = {}) {
  const rng = createRng(hashSeed(`set:${mode}:${seed}`));
  let wanted;
  if (mode === 'kot') {
    wanted = mixedSet(KOT_MIX, rng);
  } else if (mode === 'matrices') {
    wanted = mixedSet({ matrices: modeInfo('matrices').questions }, rng);
  } else if (mode === 'training') {
    if (!EXAM_SECTIONS.includes(section)) throw new Error(`Unknown section "${section}"`);
    wanted = Array.from({ length: TRAINING_COUNT }, () => ({ section, level }));
  } else if (mode === 'warmup') {
    const weak = weakSections(history, 3);
    wanted = Array.from({ length: WARMUP_COUNT }, (_, i) => ({ section: weak[i % weak.length], level: 2 }));
    wanted = rng.shuffle(wanted);
  } else {
    throw new Error(`Unknown mode "${mode}"`);
  }
  return pickSeeds(wanted, seed);
}

export function questionOf(item) {
  return createQuestion(item.section, item.level, item.seed);
}

// A new attempt. `now` is Date.now() of the start.
export function createAttempt(mode, {
  seed = randomSeed(), now = Date.now(), section = null, level = 1, history = [], timeScale = 1,
} = {}) {
  const items = buildSet(mode, seed, { section, level, history });
  return {
    id: `${mode}-${now.toString(36)}-${(seed >>> 0).toString(36)}`,
    mode,
    section,
    level: mode === 'training' ? level : null,
    seed,
    items,
    answers: items.map(() => null),
    current: 0,
    limitMs: limitFor(mode),
    timeScale,
    startedAt: now,
    elapsedMs: 0,
    runningSince: now,
    finishedAt: null,
  };
}

// ---- Timer -----------------------------------------------------------------

export function elapsed(attempt, now = Date.now()) {
  const running = attempt.runningSince === null ? 0 : Math.max(0, now - attempt.runningSince);
  return attempt.elapsedMs + running * (attempt.timeScale || 1);
}

// Remaining time in ms (never below 0), or null for an untimed mode.
export function remaining(attempt, now = Date.now()) {
  if (!attempt.limitMs) return null;
  return Math.max(0, attempt.limitMs - elapsed(attempt, now));
}

export function isTimeUp(attempt, now = Date.now()) {
  return attempt.limitMs ? remaining(attempt, now) <= 0 : false;
}

// 'normal' | 'warn' | 'danger' — the colour of the timer.
export function timerState(remainingMs) {
  if (remainingMs === null) return 'normal';
  if (remainingMs <= DANGER_MS) return 'danger';
  if (remainingMs <= WARN_MS) return 'warn';
  return 'normal';
}

// The attempt with its clock stopped at `now`: this form goes to storage.
export function pause(attempt, now = Date.now()) {
  if (attempt.runningSince === null) return attempt;
  const spent = elapsed(attempt, now);
  return { ...attempt, elapsedMs: attempt.limitMs ? Math.min(spent, attempt.limitMs) : spent, runningSince: null };
}

export function resume(attempt, now = Date.now()) {
  if (attempt.runningSince !== null) return attempt;
  return { ...attempt, runningSince: now };
}

// mm:ss (h:mm:ss from an hour)
export function formatTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// ---- Answers and navigation -------------------------------------------------

export function answer(attempt, index, choice) {
  const answers = attempt.answers.slice();
  answers[index] = choice;
  return { ...attempt, answers };
}

export function goTo(attempt, index) {
  const current = Math.max(0, Math.min(attempt.items.length - 1, index));
  return { ...attempt, current };
}

export function unanswered(attempt) {
  return attempt.answers.reduce((list, a, i) => (a === null ? [...list, i] : list), []);
}

// Next question without an answer after `from` (wrapping around), or -1.
export function nextUnanswered(attempt, from = attempt.current) {
  const n = attempt.items.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (attempt.answers[i] === null) return i;
  }
  return -1;
}

// Skip: go to the next unanswered question (the current one stays empty and
// can be answered later), or simply to the next one.
export function skip(attempt) {
  const next = nextUnanswered(attempt);
  if (next === -1 || next === attempt.current) return goTo(attempt, attempt.current + 1);
  return goTo(attempt, next);
}

// ---- Scoring ----------------------------------------------------------------

// answers[i] is the chosen option index or null. The correct indexes come
// from the questions (rebuilt from the items unless passed in).
export function score(items, answers, correctIndexes = items.map((it) => questionOf(it).answerIndex)) {
  const bySection = Object.create(null);
  const mistakes = [];
  let correct = 0;
  let skipped = 0;
  items.forEach((item, i) => {
    const s = bySection[item.section] || (bySection[item.section] = { correct: 0, total: 0 });
    s.total += 1;
    if (answers[i] === null || answers[i] === undefined) {
      skipped += 1;
      mistakes.push(i);
    } else if (answers[i] === correctIndexes[i]) {
      correct += 1;
      s.correct += 1;
    } else {
      mistakes.push(i);
    }
  });
  const total = items.length;
  return {
    correct,
    total,
    wrong: total - correct - skipped,
    skipped,
    percent: total ? Math.round((correct / total) * 100) : 0,
    bySection,
    mistakes,
  };
}

// The finished attempt as a history record.
export function finish(attempt, now = Date.now()) {
  const stopped = pause(attempt, now);
  const result = score(stopped.items, stopped.answers);
  return {
    id: stopped.id,
    mode: stopped.mode,
    section: stopped.section,
    level: stopped.level,
    seed: stopped.seed,
    startedAt: stopped.startedAt,
    finishedAt: now,
    elapsedMs: stopped.elapsedMs,
    limitMs: stopped.limitMs,
    timedOut: !!stopped.limitMs && stopped.elapsedMs >= stopped.limitMs,
    items: stopped.items,
    answers: stopped.answers,
    ...result,
  };
}

// ---- Storage ----------------------------------------------------------------
// store keys: 'active' → { [slot]: attempt } (one unfinished attempt per mode,
// training per section), 'history' → [record, …] oldest first.

export function slotOf(mode, section = null) {
  return mode === 'training' ? `training:${section}` : mode;
}

export function getActive(store, slot) {
  const all = store.get('active', {});
  const attempt = all && all[slot];
  return attempt && Array.isArray(attempt.items) ? attempt : null;
}

export function saveActive(store, attempt, now = Date.now()) {
  const slot = slotOf(attempt.mode, attempt.section);
  store.update('active', (all) => ({ ...(all || {}), [slot]: pause(attempt, now) }), {});
}

export function clearActive(store, slot) {
  store.update('active', (all) => {
    const next = { ...(all || {}) };
    delete next[slot];
    return next;
  }, {});
}

export function activeList(store) {
  return Object.values(store.get('active', {}) || {}).filter((a) => a && Array.isArray(a.items));
}

export function getHistory(store) {
  const list = store.get('history', []);
  return Array.isArray(list) ? list : [];
}

export function addToHistory(store, record) {
  store.update('history', (list) => {
    const next = (Array.isArray(list) ? list : []).filter((r) => r.id !== record.id);
    next.push(record);
    return next.slice(-HISTORY_LIMIT);
  }, []);
  return record;
}

export function findRecord(store, id) {
  return getHistory(store).find((r) => r.id === id) || null;
}

// Finishes the attempt: history gets the record, the active slot is freed.
export function complete(store, attempt, now = Date.now()) {
  const record = addToHistory(store, finish(attempt, now));
  clearActive(store, slotOf(attempt.mode, attempt.section));
  return record;
}

// Earlier records of the same mode (and section for training), newest first.
export function previousOf(store, record) {
  return getHistory(store)
    .filter((r) => r.id !== record.id && r.mode === record.mode && r.section === record.section
      && r.finishedAt <= record.finishedAt)
    .sort((a, b) => b.finishedAt - a.finishedAt);
}
