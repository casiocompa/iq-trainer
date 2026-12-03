// Statistics from the attempt history (plan session 8). Pure functions
// without DOM: the screen (js/statsView.js) only draws what these return.
//
// Exam records (KOT, matrices, training, warm-up) carry bySection
// {section: {correct, total}}; exercise records (kind: 'drill') are counted
// separately, by their mode (schulte | proof | words).
//
// Time per question: a record keeps only the time of the whole attempt, so
// its time is spread over its questions evenly. For training (one section)
// this is exact; for mixed exams it is the average of that attempt.
import { EXAM_SECTIONS } from './session.js';

export const CHART_LIMIT = 20;

export const isDrill = (r) => !!r && r.kind === 'drill';
const isExam = (r) => !!r && !isDrill(r) && Number(r.total) > 0;

// KOT attempts for the chart, oldest first, at most `limit` of the latest.
export function kotPoints(history, limit = CHART_LIMIT) {
  return (history || [])
    .filter((r) => r && r.mode === 'kot' && Number.isFinite(r.correct) && Number(r.total) > 0)
    .sort((a, b) => a.finishedAt - b.finishedAt)
    .slice(-limit)
    .map((r) => ({ id: r.id, finishedAt: r.finishedAt, correct: r.correct, total: r.total, percent: r.percent }));
}

// Accuracy and average time per question of every exam section.
// accuracy is 0…100 or null (never tried), avgMs is ms or null.
export function sectionStats(history) {
  // No prototype: a key like "__proto__" from an imported record finds nothing.
  const acc = Object.create(null);
  EXAM_SECTIONS.forEach((s) => { acc[s] = { section: s, correct: 0, total: 0, timeMs: 0, timed: 0 }; });
  for (const r of history || []) {
    if (!isExam(r)) continue;
    const perQuestion = Number.isFinite(r.elapsedMs) && r.elapsedMs > 0 ? r.elapsedMs / r.total : null;
    for (const [s, v] of Object.entries(r.bySection || {})) {
      const a = acc[s];
      if (!a || !v || typeof v !== 'object') continue;
      a.correct += Number(v.correct) || 0;
      a.total += Number(v.total) || 0;
      if (perQuestion !== null) {
        a.timeMs += perQuestion * (Number(v.total) || 0);
        a.timed += Number(v.total) || 0;
      }
    }
  }
  return EXAM_SECTIONS.map((s) => {
    const a = acc[s];
    return {
      section: s,
      correct: a.correct,
      total: a.total,
      accuracy: a.total ? Math.round((a.correct / a.total) * 100) : null,
      avgMs: a.timed ? Math.round(a.timeMs / a.timed) : null,
    };
  });
}

// The n weakest sections that were tried, weakest first (equal accuracy:
// the one with fewer answers first, then the catalogue order).
export function weakest(history, n = 3) {
  return sectionStats(history)
    .map((s, i) => ({ ...s, i }))
    .filter((s) => s.total > 0)
    .sort((a, b) => a.correct / a.total - b.correct / b.total || a.total - b.total || a.i - b.i)
    .slice(0, n)
    .map(({ i, ...s }) => s);
}

// Totals over all exam attempts.
export function overview(history) {
  let attempts = 0;
  let answered = 0;
  let correct = 0;
  for (const r of history || []) {
    if (!isExam(r)) continue;
    attempts += 1;
    answered += r.total;
    correct += Number(r.correct) || 0;
  }
  return {
    attempts,
    answered,
    correct,
    accuracy: answered ? Math.round((correct / answered) * 100) : null,
    drills: (history || []).filter(isDrill).length,
  };
}

// Best results of the exercises: Schulte — shortest time, proofreading —
// best accuracy, 10 words — most words over three trials. null = never done.
export function drillBests(history) {
  const of = (mode) => (history || []).filter((r) => isDrill(r) && r.mode === mode);
  const schulte = of('schulte').filter((r) => Number.isFinite(r.elapsedMs));
  const proof = of('proof').filter((r) => Number.isFinite(r.percent));
  const words = of('words').filter((r) => Number.isFinite(r.correct));
  const best = (list, better) => (list.length ? list.reduce((a, b) => (better(b, a) ? b : a)) : null);
  return {
    schulte: best(schulte, (b, a) => b.elapsedMs < a.elapsedMs),
    proof: best(proof, (b, a) => b.percent > a.percent),
    words: best(words, (b, a) => b.correct > a.correct),
  };
}

// Geometry of the score chart in pixels: points spread evenly from left to
// right (one point sits in the middle), 0 at the bottom, `max` at the top.
export function chartLayout(values, {
  width, height, max, top = 16, right = 16, bottom = 28, left = 36,
}) {
  const w = Math.max(1, width - left - right);
  const hgt = Math.max(1, height - top - bottom);
  const n = values.length;
  const x = values.map((_, i) => (n === 1 ? left + w / 2 : left + (w * i) / (n - 1)));
  const y = values.map((v) => top + hgt * (1 - Math.max(0, Math.min(max, v)) / max));
  const ticks = [0, max / 2, max].map((v) => ({ value: v, y: top + hgt * (1 - v / max) }));
  const round = (v) => Math.round(v * 10) / 10;
  const line = x.map((xi, i) => `${i ? 'L' : 'M'}${round(xi)} ${round(y[i])}`).join(' ');
  const base = top + hgt;
  const area = n > 1 ? `${line} L${round(x[n - 1])} ${round(base)} L${round(x[0])} ${round(base)} Z` : '';
  return { x, y, ticks, line, area, left, right: width - right, top, base };
}
