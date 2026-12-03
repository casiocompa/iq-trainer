// Screens of the attention and memory exercises (plan §2). Logic lives in
// js/drills.js; this file draws and reacts to taps.
//
// Routes:
//   #/training/attention             list: Schulte table, proofreading test
//   #/training/attention/<id>        start screen of schulte | proof
//   #/training/memory                start screen of "10 words"
//   #/drill/<schulte|proof|words>    the running exercise (no tab bar)
//   #/result/<id>                    results (modes.js hands drill records here)
// An exercise is short, so it is not saved half-way: leaving the screen
// drops it. The finished one goes to the history with addToHistory().
import { h } from './dom.js';
import { track } from './analytics.js';
import { t } from './i18n.js';
import { href } from './router.js';
import { store } from './store.js';
import { icon } from './icons.js';
import { emptyState } from './ui.js';
import { randomSeed } from './rng.js';
import { addToHistory, getHistory, formatTime } from './session.js';
import {
  drillInfo, drillsOf, createSchulte, schulteTap, schulteRecord, schulteBest,
  proofGrid, isTarget, toggleMark, proofRecord, PROOF_MS,
  memoryWords, addRecall, emptyTrial, wordsRecord, WORDS_SHOW_MS, WORDS_TRIALS,
} from './drills.js';

const secondsFmt = new Intl.NumberFormat('uk', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const seconds = (ms) => t('drill.seconds', { n: secondsFmt.format(ms / 1000) });
const drillTitle = (id) => t(`modes.${id}.title`);

function back(to) {
  return h('a', { class: 'back', href: to }, t('common.back'));
}

function title(text) {
  return h('h1', { class: 'large-title', tabindex: '-1' }, text);
}

function statRow(label, value) {
  return h('li', null, h('div', { class: 'row' },
    h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, label)),
    h('span', { class: 'row-value' }, value)));
}

function listOf(id) {
  return getHistory(store).filter((r) => r.mode === id);
}

// Start page of a drill: where "back" leads and where "again" leads.
function startHref(id) {
  return drillInfo(id).section === 'memory' ? href('training', 'memory') : href('training', 'attention', id);
}

function sectionHref(id) {
  return drillInfo(id).section === 'memory' ? href('training') : href('training', 'attention');
}

// Short summary of a record for lists: seconds, percent or "4 → 6 → 9".
function summary(r) {
  if (r.mode === 'schulte') return seconds(r.elapsedMs);
  if (r.mode === 'words') return (r.counts || []).join(' → ');
  return `${r.percent}%`;
}

function bestOf(id, list) {
  if (!list.length) return null;
  if (id === 'schulte') return list.reduce((a, b) => (b.elapsedMs < a.elapsedMs ? b : a));
  return list.reduce((a, b) => (b.correct / b.total > a.correct / a.total ? b : a));
}

// ---- Start screens ------------------------------------------------------------

// #/training/attention[/id] and #/training/memory
export function drillSection(section, params) {
  if (section === 'memory') return drillStart('words');
  const id = params[0];
  if (id && drillInfo(id) && drillInfo(id).section === section) return drillStart(id);
  const rows = drillsOf(section).map((d) => {
    const list = listOf(d.id);
    const best = bestOf(d.id, list);
    return h('li', null, h('a', { class: 'row', href: href('training', section, d.id) },
      h('span', { class: 'row-icon' }, icon(section)),
      h('span', { class: 'row-text' },
        h('span', { class: 'row-title' }, drillTitle(d.id)),
        h('span', { class: 'row-desc' }, t(`modes.${d.id}.desc`))),
      best ? h('span', { class: 'row-value' }, summary(best)) : null,
      icon('chevron', 'icon chevron')));
  });
  return h('section', { class: 'page' },
    back(href('training')),
    title(t(`sections.${section}.title`)),
    h('p', { class: 'intro' }, t(`sections.${section}.desc`)),
    h('ul', { class: 'list' }, rows));
}

function drillStart(id) {
  const list = listOf(id);
  const last = list[list.length - 1];
  const best = bestOf(id, list);
  return h('section', { class: 'page' },
    back(sectionHref(id)),
    title(drillTitle(id)),
    h('div', { class: 'card' },
      h('p', { class: 'card-title' }, t('mode.rulesTitle')),
      h('p', { class: 'card-text' }, t(`drill.rules.${id}`))),
    h('a', { class: 'button primary wide', href: href('drill', id) }, t('drill.start')),
    list.length ? [
      h('h2', { class: 'section-title' }, t('drill.historyTitle')),
      h('ul', { class: 'list' },
        h('li', null, h('a', { class: 'row', href: href('result', last.id) },
          h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, t('drill.last'))),
          h('span', { class: 'row-value' }, summary(last)),
          icon('chevron', 'icon chevron'))),
        h('li', null, h('a', { class: 'row', href: href('result', best.id) },
          h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, t('drill.best'))),
          h('span', { class: 'row-value' }, summary(best)),
          icon('chevron', 'icon chevron')))),
    ] : null);
}

// ---- Running exercise -----------------------------------------------------------

// Common frame: a clock repainted by an interval, stopped when the screen goes.
function runner(root, tickMs, onTick) {
  let stopped = false;
  const interval = setInterval(() => {
    if (stopped) return;
    if (!root.isConnected) { stop(); return; }
    onTick();
  }, tickMs);
  const onHash = () => { if (!root.isConnected) stop(); };
  window.addEventListener('hashchange', onHash);
  function stop() {
    stopped = true;
    clearInterval(interval);
    window.removeEventListener('hashchange', onHash);
  }
  return { stop, get stopped() { return stopped; } };
}

function finishWith(record, clock) {
  clock.stop();
  addToHistory(store, record);
  track('finish', { mode: 'drill', section: record.mode });
  location.hash = href('result', record.id);
}

function runHeader(id, timerEl, ...rest) {
  return h('header', { class: 'run-header' },
    h('div', { class: 'run-bar' },
      h('a', { class: 'back run-exit', href: startHref(id) }, t('drill.exit')),
      timerEl),
    ...rest);
}

export function drillScreen(params) {
  const id = params[0];
  if (id === 'schulte' || id === 'proof' || id === 'words') track('start', { mode: 'drill', section: id });
  if (id === 'schulte') return schulteRun();
  if (id === 'proof') return proofRun();
  if (id === 'words') return wordsRun();
  return h('section', { class: 'page' }, back(href('training')), emptyState('run.missing', 'run.missingHint'));
}

function schulteRun() {
  let state = createSchulte(randomSeed(), Date.now());
  const root = h('section', { class: 'page drill', dataset: { drill: 'schulte' } });
  const timerEl = h('span', { class: 'timer', role: 'timer' }, formatTime(0));
  const findEl = h('p', { class: 'run-progress' });
  const statusEl = h('p', { class: 'drill-status', role: 'status', 'aria-live': 'polite' });
  const flashes = new Map();

  const cells = state.grid.map((n) => h('button', {
    class: 'schulte-cell', type: 'button', dataset: { n: String(n) },
    'aria-label': t('drill.schulte.cell', { n }),
    onclick: () => tap(n),
  }, String(n)));

  function flash(cell, kind) {
    clearTimeout(flashes.get(cell));
    cell.dataset.flash = kind;
    flashes.set(cell, setTimeout(() => { delete cell.dataset.flash; }, 450));
  }

  function paint() {
    findEl.textContent = t('drill.schulte.find', { n: Math.min(state.next, 25) });
    timerEl.textContent = formatTime(Date.now() - state.startedAt);
  }

  function tap(n) {
    if (clock.stopped) return;
    const cell = cells[state.grid.indexOf(n)];
    const r = schulteTap(state, n, Date.now());
    state = r.state;
    flash(cell, r.ok ? 'ok' : 'wrong');
    statusEl.textContent = r.ok ? '' : `${t('drill.schulte.wrong', { n: state.next })} · ${t('drill.schulte.errors', { n: state.errors })}`;
    paint();
    if (r.done) finishWith(schulteRecord(state), clock);
  }

  root.append(
    runHeader('schulte', timerEl, findEl),
    h('div', { class: 'schulte', role: 'group', 'aria-label': t('drill.schulte.gridLabel') }, cells),
    statusEl);
  const clock = runner(root, 200, paint);
  paint();
  return root;
}

function proofRun() {
  const grid = proofGrid(randomSeed());
  const startedAt = Date.now();
  let marks = [];
  const root = h('section', { class: 'page drill', dataset: { drill: 'proof' } });
  const timerEl = h('span', { class: 'timer', role: 'timer' });
  const markedEl = h('span', { class: 'proof-count' });
  const targetsEl = h('p', { class: 'proof-targets' },
    t('drill.proof.targets', { list: '' }),
    grid.targets.map((l) => h('span', { class: 'proof-target' }, l)));

  const cells = grid.letters.map((letter, i) => h('button', {
    class: 'proof-cell', type: 'button', 'aria-pressed': 'false',
    'aria-label': t('drill.proof.cell', { letter, row: Math.floor(i / grid.cols) + 1 }),
    onclick: () => {
      if (clock.stopped) return;
      marks = toggleMark(marks, i);
      cells[i].setAttribute('aria-pressed', marks.includes(i) ? 'true' : 'false');
      paint();
    },
  }, letter));

  function finish(complete) {
    if (clock.stopped) return;
    finishWith(proofRecord(grid, marks, startedAt, Date.now(), complete), clock);
  }

  function paint() {
    const left = Math.max(0, PROOF_MS - (Date.now() - startedAt));
    timerEl.textContent = formatTime(left);
    timerEl.dataset.state = left <= 10000 ? 'danger' : left <= 30000 ? 'warn' : 'normal';
    markedEl.textContent = t('drill.proof.marked', { n: marks.length });
    if (left <= 0) finish(false);
  }

  root.append(
    runHeader('proof', timerEl,
      h('div', { class: 'proof-bar' }, targetsEl, markedEl)),
    h('div', {
      class: 'proof-grid', role: 'group', 'aria-label': t('drill.proof.gridLabel'),
      style: `--cols: ${grid.cols}`,
    }, cells),
    h('button', { class: 'button primary wide', type: 'button', onclick: () => finish(true) }, t('drill.proof.finish')));
  const clock = runner(root, 250, paint);
  paint();
  return root;
}

function wordsRun() {
  const seed = randomSeed();
  const words = memoryWords(seed);
  const startedAt = Date.now();
  const trials = [];
  let trial = emptyTrial();
  let phase = 'show';
  let phaseStart = Date.now();
  let message = '';

  const root = h('section', { class: 'page drill', dataset: { drill: 'words' } });
  const timerEl = h('span', { class: 'timer', role: 'timer' });

  function trialLabel() {
    return h('p', { class: 'run-progress' }, t('drill.words.trial', { n: trials.length + 1, total: WORDS_TRIALS }));
  }

  function toRecall() {
    phase = 'recall';
    message = '';
    draw();
    root.querySelector('.recall-input')?.focus();
  }

  function endTrial() {
    trials.push(trial);
    if (trials.length >= WORDS_TRIALS) {
      finishWith(wordsRecord(seed, words, trials, startedAt, Date.now()), clock);
      return;
    }
    message = t('drill.words.trialDone', { n: trials.length, count: trial.recalled.length, total: words.length });
    trial = emptyTrial();
    phase = 'show';
    phaseStart = Date.now();
    draw();
  }

  function showView() {
    return [
      runHeader('words', timerEl, trialLabel()),
      message ? h('p', { class: 'note info', role: 'status' }, message) : null,
      h('p', { class: 'card-title' }, t('drill.words.memorize')),
      h('ol', { class: 'word-list' }, words.map((w) => h('li', null, w))),
      h('button', { class: 'button primary wide', type: 'button', onclick: toRecall }, t('drill.words.ready')),
    ];
  }

  function recallView() {
    const input = h('input', {
      class: 'recall-input', type: 'text', id: 'recall-input', name: 'word',
      autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false',
      enterkeyhint: 'enter', lang: 'uk', placeholder: t('drill.words.placeholder'),
    });
    const statusEl = h('p', { class: 'drill-status', role: 'status', 'aria-live': 'polite' }, message);
    const countEl = h('p', { class: 'footnote' });
    const chips = h('ul', { class: 'chips', 'aria-label': t('drill.words.listLabel') });

    // Updated in place: redrawing the form would drop the keyboard on iOS.
    function update() {
      countEl.textContent = t('drill.words.recalled', { n: trial.recalled.length, total: words.length });
      chips.replaceChildren(
        ...trial.recalled.map((i) => h('li', { class: 'chip', dataset: { ok: 'true' } }, words[i])),
        ...trial.intrusions.map((w) => h('li', { class: 'chip', dataset: { ok: 'false' } }, w)));
      chips.hidden = !chips.childElementCount;
      statusEl.textContent = message;
    }

    const form = h('form', {
      class: 'recall-form',
      onsubmit: (e) => {
        e.preventDefault();
        const text = input.value;
        const r = addRecall(trial, text, words);
        input.value = '';
        input.focus();
        if (r.result === 'empty') return;
        trial = r.trial;
        const word = r.index !== undefined ? words[r.index] : text.trim();
        message = t(`drill.words.${r.result}`, { word });
        statusEl.dataset.result = r.result;
        update();
      },
    },
    h('label', { class: 'visually-hidden', for: 'recall-input' }, t('drill.words.inputLabel')),
    input,
    h('button', { class: 'button primary', type: 'submit' }, t('drill.words.add')));
    update();
    // The field stays at the top of the screen, inside the sticky header, so
    // the on-screen keyboard never covers it.
    return [
      runHeader('words', timerEl, trialLabel(),
        h('p', { class: 'recall-title' }, t('drill.words.recall')),
        form,
        statusEl),
      countEl,
      chips,
      h('button', { class: 'button wide', type: 'button', onclick: endTrial },
        trials.length + 1 >= WORDS_TRIALS ? t('drill.words.results') : t('drill.words.endTrial')),
    ];
  }

  function paint() {
    if (phase === 'show') {
      const left = Math.max(0, WORDS_SHOW_MS - (Date.now() - phaseStart));
      timerEl.hidden = false;
      timerEl.textContent = formatTime(left);
      timerEl.dataset.state = left <= 5000 ? 'warn' : 'normal';
      if (left <= 0) toRecall();
    } else {
      timerEl.hidden = true;
    }
  }

  function draw() {
    root.dataset.phase = phase;
    root.replaceChildren(...(phase === 'show' ? showView() : recallView()).filter(Boolean));
    paint();
  }

  const clock = runner(root, 250, paint);
  draw();
  return root;
}

// ---- Results --------------------------------------------------------------------

export function drillResult(record) {
  const id = record.mode;
  const body = id === 'schulte' ? schulteResult(record)
    : id === 'proof' ? proofResult(record)
      : wordsResult(record);
  return h('section', { class: 'page' },
    title(t('result.title')),
    h('p', { class: 'intro' }, drillTitle(id)),
    body,
    h('div', { class: 'actions' },
      h('a', { class: 'button', href: href('drill', id) }, t('drill.again')),
      h('a', { class: 'button primary', href: startHref(id) }, t('drill.done'))));
}

function bigCard(main, sub) {
  return h('div', { class: 'score-card' },
    h('p', { class: 'score-big' }, main),
    sub ? h('p', { class: 'score-percent' }, sub) : null);
}

function schulteResult(r) {
  const history = getHistory(store).filter((x) => x.finishedAt <= r.finishedAt);
  const before = schulteBest(history, r.id);
  let note;
  if (before === null) note = t('drillResult.firstTry');
  else if (r.elapsedMs < before) note = t('drillResult.newBest');
  else note = t('drillResult.bestWas', { time: seconds(before) });
  return [
    bigCard(seconds(r.elapsedMs), note),
    h('ul', { class: 'list' },
      statRow(t('drillResult.errors'), String(r.errors)),
      statRow(t('drillResult.accuracy'), `${r.percent}%`)),
  ];
}

function proofResult(r) {
  const grid = proofGrid(r.seed);
  const marks = new Set(r.marks || []);
  const cells = grid.letters.map((letter, i) => {
    let state = 'idle';
    if (i < r.scanned) {
      const target = isTarget(grid, i);
      if (marks.has(i)) state = target ? 'hit' : 'false';
      else if (target) state = 'missed';
    } else state = 'unseen';
    return h('span', { class: 'proof-cell static', dataset: { state } }, letter);
  });
  return [
    bigCard(`${r.percent}%`, t('drillResult.accuracy')),
    r.timedOut ? h('p', { class: 'note warn' }, t('drillResult.timeUp')) : null,
    h('ul', { class: 'list' },
      statRow(t('drillResult.speed'), t('drillResult.speedValue', { n: r.speed })),
      statRow(t('drillResult.scanned'), t('drillResult.scannedValue', { n: r.scanned, total: grid.letters.length })),
      statRow(t('drillResult.hits'), String(r.hits)),
      statRow(t('drillResult.missed'), String(r.missed)),
      statRow(t('drillResult.falseMarks'), String(r.falseMarks)),
      statRow(t('drillResult.time'), formatTime(r.elapsedMs))),
    h('h2', { class: 'section-title' }, t('drillResult.review')),
    h('p', { class: 'footnote' }, `${t('drill.proof.targets', { list: grid.targets.join(', ') })}. ${t('drillResult.legend')}`),
    h('div', { class: 'proof-grid review', style: `--cols: ${grid.cols}`, 'aria-hidden': 'true' }, cells),
  ];
}

function wordsResult(r) {
  const n = r.trials.length;
  const rows = r.words.map((word, i) => {
    const got = r.trials.map((tr, k) => (tr.includes(i) ? k + 1 : null)).filter(Boolean);
    return h('li', null, h('div', { class: 'row' },
      h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, word)),
      h('span', { class: 'trial-marks', 'aria-label': got.length ? t('drillResult.recalledIn', { list: got.join(', ') }) : t('drillResult.never') },
        r.trials.map((tr) => h('span', { class: 'trial-mark', dataset: { ok: tr.includes(i) ? 'true' : 'false' }, 'aria-hidden': 'true' },
          tr.includes(i) ? '✓' : '·')))));
  });
  const extra = [...new Set((r.intrusions || []).flat())];
  return [
    bigCard(r.counts.join(' → '), t('drillResult.curve')),
    h('h2', { class: 'section-title' }, t('drillResult.trials')),
    h('ul', { class: 'list' },
      r.counts.map((c, k) => h('li', null, h('div', { class: 'row section-row' },
        h('span', { class: 'row-text' },
          h('span', { class: 'row-title' }, t('drillResult.trialItem', { n: k + 1 })),
          h('span', { class: 'progress small', 'aria-hidden': 'true' },
            h('span', { class: 'progress-fill', style: `width: ${(c / r.words.length) * 100}%` }))),
        h('span', { class: 'row-value' }, t('mode.scoreOf', { correct: c, total: r.words.length }))))),
      statRow(t('drillResult.total'), t('mode.scoreOf', { correct: r.correct, total: r.words.length * n }))),
    h('h2', { class: 'section-title' }, t('drillResult.wordsTitle')),
    h('ul', { class: 'list' }, rows),
    extra.length ? [
      h('h2', { class: 'section-title' }, t('drillResult.intrusions')),
      h('p', { class: 'card card-text' }, extra.join(', ')),
    ] : null,
  ];
}
