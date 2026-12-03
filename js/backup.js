// Export and import of the attempt history as a JSON file (plan session 8).
// Pure functions: the settings screen (js/settingsView.js) reads the file
// and saves the merged list with the store.
import { SCHEMA_VERSION } from './store.js';
import { HISTORY_LIMIT, EXAM_SECTIONS } from './session.js';
import { MODES } from './catalog.js';
import { DRILLS } from './drills.js';

export const BACKUP_APP = 'iq-trainer';

export function exportPayload(history, now = Date.now()) {
  return {
    app: BACKUP_APP,
    type: 'history',
    schema: SCHEMA_VERSION,
    exportedAt: new Date(now).toISOString(),
    history: Array.isArray(history) ? history : [],
  };
}

export function backupFileName(now = Date.now()) {
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  return `iq-trainer-history-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

// Limits of an import (session 9.5): the file is read only up to
// MAX_IMPORT_BYTES, a record may take at most MAX_RECORD_CHARS as JSON, and a
// record "from the future" (more than a day ahead of this device's clock) is
// refused, so it can neither break the date formatting nor push the own
// records out of the history.
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_RECORD_CHARS = 20000;
export const MAX_ITEMS = 100;
export const FUTURE_SLACK_MS = 24 * 60 * 60 * 1000;

const EXAM_MODES = MODES.map((m) => m.id);
const DRILL_SECTIONS = [...new Set(DRILLS.map((d) => d.section))];

const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const count = (v, max = 1e9) => Number.isInteger(v) && v >= 0 && v <= max;
const optNum = (v) => v === undefined || v === null || (num(v) && v >= 0);
const has = (list, v) => typeof v === 'string' && list.includes(v);
const strList = (v, maxLen, maxChars) => Array.isArray(v) && v.length <= maxLen
  && v.every((x) => typeof x === 'string' && x.length <= maxChars);
const intList = (v, maxLen, below) => Array.isArray(v) && v.length <= maxLen
  && v.every((x) => count(x, below - 1));

// {section: {correct, total}} with known sections only.
function validBySection(v, sections) {
  if (v === undefined) return true;
  if (!isObj(v)) return false;
  return Object.keys(v).every((k) => has(sections, k)
    && isObj(v[k]) && count(v[k].correct) && count(v[k].total) && v[k].correct <= v[k].total);
}

function validExam(r) {
  if (r.kind !== undefined || !has(EXAM_MODES, r.mode)) return false;
  if (r.section !== undefined && r.section !== null && !has(EXAM_SECTIONS, r.section)) return false;
  if (!num(r.elapsedMs) || r.elapsedMs < 0) return false;
  const { items, answers } = r;
  if (!Array.isArray(items) || !Array.isArray(answers)) return false;
  if (!items.length || items.length > MAX_ITEMS || items.length !== answers.length) return false;
  if (!items.every((it) => isObj(it) && has(EXAM_SECTIONS, it.section)
    && [1, 2, 3].includes(it.level) && Number.isInteger(it.seed))) return false;
  if (!answers.every((a) => a === null || count(a, 7))) return false;
  if (r.total !== items.length) return false;
  if (r.mistakes !== undefined && !intList(r.mistakes, items.length, items.length)) return false;
  return validBySection(r.bySection, EXAM_SECTIONS);
}

function validDrill(r) {
  const info = DRILLS.find((d) => d.id === r.mode);
  if (!info || r.section !== info.section) return false;
  if (!validBySection(r.bySection, DRILL_SECTIONS)) return false;
  if (r.mode === 'schulte') return num(r.elapsedMs) && r.elapsedMs >= 0 && count(r.errors);
  if (r.mode === 'proof') {
    return num(r.elapsedMs) && r.elapsedMs >= 0 && Number.isInteger(r.seed)
      && intList(r.marks, 10000, 10000)
      && ['scanned', 'hits', 'missed', 'falseMarks', 'speed'].every((k) => count(r[k]))
      && (r.targets === undefined || strList(r.targets, 10, 4));
  }
  // words
  if (!strList(r.words, 50, 60) || !r.words.length) return false;
  if (!Array.isArray(r.trials) || !r.trials.length || r.trials.length > 10) return false;
  if (!r.trials.every((tr) => intList(tr, r.words.length, r.words.length))) return false;
  if (!Array.isArray(r.counts) || r.counts.length !== r.trials.length || !r.counts.every((c) => count(c))) return false;
  return r.intrusions === undefined
    || (Array.isArray(r.intrusions) && r.intrusions.length <= 10 && r.intrusions.every((x) => strList(x, 200, 200)));
}

// A record the app can show without crashing: the fields every history
// record has, then the full shape of an exam record (question refs, answers,
// sections) or of an exercise record (kind: 'drill', by its mode).
export function validRecord(r, now = Date.now()) {
  if (!isObj(r)) return false;
  if (typeof r.id !== 'string' || !r.id || r.id.length > 100 || typeof r.mode !== 'string') return false;
  if (!num(r.finishedAt) || r.finishedAt <= 0 || r.finishedAt > now + FUTURE_SLACK_MS) return false;
  if (!optNum(r.startedAt) || !optNum(r.limitMs)) return false;
  if (!count(r.correct) || !count(r.total, 10000) || r.correct > r.total) return false;
  if (!num(r.percent) || r.percent < 0 || r.percent > 100) return false;
  if (r.level !== undefined && r.level !== null && ![1, 2, 3].includes(r.level)) return false;
  if (r.seed !== undefined && r.seed !== null && !Number.isInteger(r.seed)) return false;
  if (r.timedOut !== undefined && typeof r.timedOut !== 'boolean') return false;
  if (!['wrong', 'skipped', 'size', 'accuracy', 'targetsSeen'].every((k) => r[k] === undefined || count(r[k]))) return false;
  let size;
  try {
    size = JSON.stringify(r).length;
  } catch (e) {
    return false;
  }
  if (size > MAX_RECORD_CHARS) return false;
  return r.kind === 'drill' ? validDrill(r) : validExam(r);
}

// Only the fields the app knows are kept; dictionaries from the file get no
// prototype, so a key like "__proto__" stays an ordinary (ignored) key.
const FIELDS = ['id', 'kind', 'mode', 'section', 'level', 'seed', 'startedAt', 'finishedAt', 'elapsedMs',
  'limitMs', 'timedOut', 'correct', 'total', 'wrong', 'skipped', 'percent',
  // exercises
  'size', 'errors', 'targets', 'marks', 'scanned', 'targetsSeen', 'hits', 'missed', 'falseMarks', 'accuracy', 'speed',
  'words', 'trials', 'intrusions', 'counts'];

function normalize(r) {
  const out = {};
  FIELDS.forEach((k) => { if (r[k] !== undefined) out[k] = r[k]; });
  const bySection = Object.create(null);
  Object.keys(r.bySection || {}).forEach((k) => {
    bySection[k] = { correct: r.bySection[k].correct, total: r.bySection[k].total };
  });
  out.bySection = bySection;
  out.items = Array.isArray(r.items) ? r.items.map((it) => ({ section: it.section, level: it.level, seed: it.seed })) : [];
  out.answers = Array.isArray(r.answers) ? r.answers.slice() : [];
  out.mistakes = Array.isArray(r.mistakes) ? r.mistakes.slice() : [];
  return out;
}

// → { ok: true, records, skipped } | { ok: false, error: 'json' | 'format' | 'empty' }
export function parseBackup(text, now = Date.now()) {
  if (typeof text !== 'string') return { ok: false, error: 'json' };
  if (text.length > MAX_IMPORT_BYTES) return { ok: false, error: 'size' };
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'json' };
  }
  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && typeof data === 'object' && Array.isArray(data.history)) {
    if (data.app !== undefined && data.app !== BACKUP_APP) return { ok: false, error: 'format' };
    list = data.history;
  }
  if (!list) return { ok: false, error: 'format' };
  if (!list.length) return { ok: false, error: 'empty' };
  const records = list.filter((r) => validRecord(r, now)).map(normalize);
  if (!records.length) return { ok: false, error: 'format' };
  return { ok: true, records, skipped: list.length - records.length };
}

// Adds the imported records to the history without pushing out the own ones:
// a record already there (same id) is kept as it is; imported records only
// fill the free places up to `limit` (the latest of them first), and the
// list is sorted by time. added = imported records in the result,
// dropped = new imported records that did not fit.
export function mergeHistory(current, incoming, limit = HISTORY_LIMIT) {
  const own = Array.isArray(current) ? current : [];
  const ids = new Set(own.map((r) => r && r.id));
  const fresh = [];
  (incoming || []).forEach((r) => {
    if (!ids.has(r.id)) {
      ids.add(r.id);
      fresh.push(r);
    }
  });
  const room = Math.max(0, limit - own.length);
  const take = room ? fresh.slice().sort((a, b) => a.finishedAt - b.finishedAt).slice(-room) : [];
  const history = [...own, ...take].sort((a, b) => a.finishedAt - b.finishedAt).slice(-limit);
  return { history, added: take.length, dropped: fresh.length - take.length };
}
