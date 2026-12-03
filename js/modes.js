// Screens of the modes (plan §3): the start screen of a mode, the question
// screen of an attempt, the results and the review of a mistake.
// Logic lives in js/session.js; this file only draws and reacts to taps.
//
// Routes:
//   #/exam/<mode>                 start screen of kot | matrices | warmup
//   #/training/<section>[/<lvl>]  start screen of training
//   #/attempt/<mode>              the running attempt (training: /training/<section>)
//   #/result/<id>[/<n>]           results; with n — review of question n
// A start screen opened as #/exam/kot?speed=30 starts an attempt with the
// clock 30× faster (debug).
import { h } from './dom.js';
import { track } from './analytics.js';
import { t } from './i18n.js';
import { href } from './router.js';
import { store } from './store.js';
import { emptyState } from './ui.js';
import { LEVELS } from './gen/index.js';
import { matrixSvg, cellSvg } from './render/matrixSvg.js';
import { drillResult } from './attention.js';
import {
  createAttempt, getActive, saveActive, slotOf, complete, getHistory, findRecord, previousOf,
  questionOf, answer, goTo, skip, nextUnanswered, unanswered, remaining, isTimeUp,
  timerState, formatTime, resume, weakSections, EXAM_SECTIONS,
} from './session.js';

const LETTERS = 'ABCDEFGH';
const FEEDBACK_MODES = ['training', 'warmup'];

const withFeedback = (attempt) => FEEDBACK_MODES.includes(attempt.mode);
const sectionTitle = (id) => t(`sections.${id}.title`);
const startHref = (mode, section) => (mode === 'training' ? href('training', section) : href('exam', mode));
const attemptHref = (mode, section) => (mode === 'training' ? href('attempt', 'training', section) : href('attempt', mode));

// Only on the author's computer: on the published site a link with ?speed=
// must not speed up someone's exam.
const DEV_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

export function debugSpeed(loc = location) {
  if (!DEV_HOSTS.includes(loc.hostname)) return 1;
  const m = /[?&]speed=(\d+)/.exec(loc.hash);
  return m ? Math.max(1, Math.min(600, Number(m[1]))) : 1;
}

function back(to) {
  return h('a', { class: 'back', href: to }, t('common.back'));
}

function title(text) {
  return h('h1', { class: 'large-title', tabindex: '-1' }, text);
}

function scoreText(r) {
  return t('mode.scoreOf', { correct: r.correct, total: r.total });
}

// ---- Start screens ------------------------------------------------------------

function resumeCard(attempt) {
  const answered = attempt.answers.filter((a) => a !== null).length;
  const left = remaining(attempt);
  const text = left === null
    ? t('mode.resumeUntimed', { answered, total: attempt.items.length })
    : t('mode.resumeTimed', { answered, total: attempt.items.length, time: formatTime(left) });
  return h('div', { class: 'card resume' },
    h('p', { class: 'card-title' }, t('mode.resumeTitle')),
    h('p', { class: 'card-text' }, text),
    h('div', { class: 'actions' },
      h('a', { class: 'button primary', href: attemptHref(attempt.mode, attempt.section) }, t('mode.resume')),
      h('button', { class: 'button', type: 'button', onclick: () => start(attempt.mode, attempt.section, attempt.level) },
        t('mode.restart'))));
}

function start(mode, section = null, level = 1) {
  const attempt = createAttempt(mode, {
    section, level, history: getHistory(store), timeScale: debugSpeed(),
  });
  saveActive(store, attempt);
  track('start', { mode, section });
  location.hash = attemptHref(mode, section);
}

function historyBlock(mode, section) {
  const list = getHistory(store).filter((r) => r.mode === mode && r.section === section);
  if (!list.length) return null;
  const last = list[list.length - 1];
  const best = list.reduce((a, b) => (b.correct / b.total > a.correct / a.total ? b : a));
  return [
    h('h2', { class: 'section-title' }, t('mode.historyTitle')),
    h('ul', { class: 'list' },
      h('li', null, h('a', { class: 'row', href: href('result', last.id) },
        h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, t('mode.last'))),
        h('span', { class: 'row-value' }, scoreText(last)))),
      h('li', null, h('a', { class: 'row', href: href('result', best.id) },
        h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, t('mode.best'))),
        h('span', { class: 'row-value' }, scoreText(best))))),
  ];
}

export function modeStart(mode) {
  const active = getActive(store, slotOf(mode));
  const speed = debugSpeed();
  const extra = mode === 'warmup'
    ? h('p', { class: 'footnote' }, t('mode.warmupSections', {
      list: weakSections(getHistory(store)).map(sectionTitle).join(', '),
    }))
    : null;
  return h('section', { class: 'page' },
    back(href('exam')),
    title(t(`modes.${mode}.title`)),
    h('div', { class: 'card' },
      h('p', { class: 'card-title' }, t('mode.rulesTitle')),
      h('p', { class: 'card-text' }, t(`mode.rules.${mode}`))),
    extra,
    speed > 1 ? h('p', { class: 'footnote' }, t('mode.debug', { speed })) : null,
    active ? resumeCard(active) : h('button', {
      class: 'button primary wide', type: 'button', onclick: () => start(mode),
    }, t('mode.start')),
    historyBlock(mode, null));
}

export function trainingStart(section, params) {
  const level = LEVELS.includes(Number(params[0])) ? Number(params[0]) : 1;
  const active = getActive(store, slotOf('training', section));
  return h('section', { class: 'page' },
    back(href('training')),
    title(sectionTitle(section)),
    h('p', { class: 'intro' }, t(`sections.${section}.desc`)),
    h('div', { class: 'card' },
      h('p', { class: 'card-title' }, t('mode.rulesTitle')),
      h('p', { class: 'card-text' }, t('mode.rules.training'))),
    h('nav', { class: 'segmented', 'aria-label': t('mode.levelLabel') },
      LEVELS.map((n) => h('a', {
        class: 'segment',
        href: href('training', section, n),
        'aria-current': n === level ? 'true' : null,
      }, t('mode.level', { n })))),
    active ? resumeCard(active) : h('button', {
      class: 'button primary wide', type: 'button', onclick: () => start('training', section, level),
    }, t('mode.start')),
    historyBlock('training', section));
}

// ---- Question body (attempt and review) ---------------------------------------

// state of option i: 'idle' | 'selected' | 'correct' | 'wrong' | 'dim'
function optionState(q, i, chosen, reveal) {
  if (!reveal) return i === chosen ? 'selected' : 'idle';
  if (i === q.answerIndex) return 'correct';
  if (i === chosen) return 'wrong';
  return 'dim';
}

function optionLabel(q, i, state) {
  const base = q.figure
    ? t('run.option', { letter: LETTERS[i] })
    : `${t('run.option', { letter: LETTERS[i] })}: ${q.options[i]}`;
  if (state === 'selected') return `${base} — ${t('run.chosen')}`;
  if (state === 'correct') return `${base} — ${t('result.rightAnswer')}`;
  if (state === 'wrong') return `${base} — ${t('result.yourAnswer')}`;
  return base;
}

function options(q, { chosen = null, reveal = false, onPick = null }) {
  const pictures = !!q.figure;
  return h('div', { class: pictures ? 'choices figure-choices' : 'choices', role: 'group' },
    q.options.map((option, i) => {
      const state = optionState(q, i, chosen, reveal);
      return h('button', {
        class: pictures ? 'choice choice-figure' : 'choice',
        type: 'button',
        dataset: { state },
        disabled: onPick ? null : true,
        'aria-pressed': state === 'selected' ? 'true' : null,
        'aria-label': optionLabel(q, i, state),
        onclick: onPick ? () => onPick(i) : null,
      },
      h('span', { class: 'option-letter', 'aria-hidden': 'true' }, LETTERS[i]),
      pictures
        ? cellSvg(q.figure.choices[i], { frame: q.figure.frame })
        : h('span', { class: 'option-text' }, option));
    }));
}

function prompt(q) {
  return [
    h('div', { class: 'question-prompt' }, q.prompt.split('\n').map((line) => h('p', null, line))),
    q.figure ? h('div', { class: 'matrix' }, matrixSvg(q.figure)) : null,
  ];
}

function explanation(q) {
  return [
    h('h2', { class: 'question-label' }, t('run.explanation')),
    h('p', { class: 'question-explanation' }, q.explanation),
  ];
}

// ---- Attempt ---------------------------------------------------------------------

export function attemptScreen(params) {
  const section = params[0] === 'training' ? params[1] : null;
  const mode = params[0];
  const slot = slotOf(mode, section);
  const saved = getActive(store, slot);
  if (!saved) {
    return h('section', { class: 'page' },
      back(startHref(mode, section)),
      emptyState('run.missing', 'run.missingHint'));
  }

  let state = resume(saved, Date.now());
  let showAll = false;
  let confirming = false;
  let done = false;
  let advanceTimer = null;
  const questions = new Map();
  const question = (i) => {
    if (!questions.has(i)) questions.set(i, questionOf(state.items[i]));
    return questions.get(i);
  };
  const feedback = withFeedback(state);
  const total = state.items.length;

  const root = h('section', { class: 'page attempt', dataset: { mode } });
  const timerEl = h('span', { class: 'timer', role: 'timer', 'aria-label': t('run.timer') });

  function persist() {
    if (!done) saveActive(store, state);
  }

  // Leaving the screen stops the clock at this very moment.
  function leave() {
    clearTimeout(advanceTimer);
    persist();
    done = true;
    stop();
  }

  function finishNow() {
    if (done) return;
    clearTimeout(advanceTimer);
    const record = complete(store, state);
    track('finish', { mode: record.mode, section: record.section, percent: record.percent });
    done = true;
    stop();
    location.hash = href('result', record.id);
  }

  function updateTimer() {
    const left = remaining(state);
    if (left === null) {
      timerEl.hidden = true;
      return;
    }
    timerEl.textContent = formatTime(left);
    timerEl.dataset.state = timerState(left);
  }

  function header() {
    const answered = state.answers.filter((a) => a !== null).length;
    return h('header', { class: 'run-header' },
      h('div', { class: 'run-bar' },
        h('a', { class: 'back run-exit', href: startHref(mode, section), onclick: leave }, t('run.exit')),
        timerEl),
      h('p', { class: 'run-progress' }, t('run.progress', { n: state.current + 1, total })),
      h('div', {
        class: 'progress', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(total),
        'aria-valuenow': String(feedback ? answered : state.current + 1),
      }, h('span', { class: 'progress-fill', style: `width: ${((feedback ? answered : state.current + 1) / total) * 100}%` })));
  }

  function pick(i) {
    const idx = state.current;
    if (feedback && state.answers[idx] !== null) return;
    state = answer(state, idx, i);
    persist();
    draw();
    if (!feedback) {
      clearTimeout(advanceTimer);
      advanceTimer = setTimeout(() => {
        if (done || state.current !== idx) return;
        if (idx < total - 1) state = goTo(state, idx + 1);
        else {
          const next = nextUnanswered(state);
          if (next === -1) return;
          state = goTo(state, next);
        }
        persist();
        draw();
      }, 350);
    }
  }

  function move(fn) {
    clearTimeout(advanceTimer);
    confirming = false;
    state = fn(state);
    persist();
    draw(true);
  }

  function examActions() {
    const isAnswered = state.answers[state.current] !== null;
    const isLast = state.current === total - 1;
    const left = unanswered(state).length;
    const row = h('div', { class: 'actions' },
      h('button', {
        class: 'button', type: 'button', disabled: state.current === 0 ? true : null,
        onclick: () => move((s) => goTo(s, s.current - 1)),
      }, t('run.prev')),
      isAnswered || isLast
        ? h('button', {
          class: 'button', type: 'button', disabled: isLast ? true : null,
          onclick: () => move((s) => goTo(s, s.current + 1)),
        }, t('run.next'))
        : h('button', { class: 'button', type: 'button', onclick: () => move(skip) }, t('run.skip')));
    const toggle = h('button', {
      class: 'button plain', type: 'button', 'aria-expanded': showAll ? 'true' : 'false',
      onclick: () => { showAll = !showAll; draw(); },
    }, showAll ? t('run.hideAll') : t('run.all'));
    const grid = showAll
      ? h('nav', { class: 'qnav', 'aria-label': t('run.navLabel') },
        state.items.map((_, i) => h('button', {
          class: 'qnav-item', type: 'button',
          dataset: { answered: state.answers[i] !== null ? 'true' : 'false' },
          'aria-current': i === state.current ? 'true' : null,
          'aria-label': `${t('run.navItem', { n: i + 1 })}, ${state.answers[i] !== null ? t('run.navAnswered') : t('run.navEmpty')}`,
          onclick: () => { showAll = false; move((s) => goTo(s, i)); },
        }, String(i + 1))))
      : null;
    const finishButton = confirming && left
      ? h('div', { class: 'card confirm', role: 'alert' },
        h('p', { class: 'card-text' }, t('run.confirmFinish', { n: left })),
        h('div', { class: 'actions' },
          h('button', { class: 'button', type: 'button', onclick: () => { confirming = false; draw(); } }, t('run.confirmNo')),
          h('button', { class: 'button danger', type: 'button', onclick: finishNow }, t('run.confirmYes'))))
      : h('button', {
        class: left ? 'button wide' : 'button primary wide', type: 'button',
        onclick: () => {
          if (left) {
            confirming = true;
            draw();
          } else finishNow();
        },
      }, t('run.finish'));
    return [row, toggle, grid, finishButton];
  }

  function feedbackBlock(q) {
    const chosen = state.answers[state.current];
    if (chosen === null) return null;
    const right = chosen === q.answerIndex;
    const last = state.current === total - 1 || nextUnanswered(state) === -1;
    return [
      h('p', { class: 'verdict', dataset: { ok: right ? 'true' : 'false' }, role: 'status' },
        right ? t('run.correct') : `${t('run.wrong')}. ${t('run.rightIs', { letter: LETTERS[q.answerIndex] })}`),
      ...explanation(q),
      h('button', {
        class: 'button primary wide', type: 'button',
        onclick: last ? finishNow : () => move((s) => goTo(s, s.current + 1)),
      }, last ? t('run.results') : t('run.next')),
    ];
  }

  function draw(focus = false) {
    const q = question(state.current);
    const chosen = state.answers[state.current];
    const reveal = feedback && chosen !== null;
    const parts = [
      header(),
      h('article', { class: 'question', 'aria-live': 'polite' },
        h('p', { class: 'question-meta' },
          h('span', null, sectionTitle(q.section)),
          h('span', null, t('result.level', { n: q.level }))),
        ...prompt(q),
        options(q, { chosen, reveal, onPick: reveal ? null : pick }),
        ...(feedback ? feedbackBlock(q) || [] : [])),
      ...(feedback ? [] : examActions()),
    ];
    root.replaceChildren(...parts.filter(Boolean));
    updateTimer();
    if (focus) root.querySelector('.question-prompt')?.scrollIntoView?.({ block: 'nearest' });
  }

  // Clock: ticks only repaint; the time itself comes from Date.now().
  let tickCount = 0;
  const tickMs = state.timeScale > 1 ? 250 : 1000;
  const tick = () => {
    if (done) return;
    if (!root.isConnected) {
      // Left the screen another way (tab bar, back gesture): pause it.
      leave();
      return;
    }
    if (isTimeUp(state)) {
      finishNow();
      return;
    }
    updateTimer();
    tickCount += 1;
    if (tickCount % Math.round(5000 / tickMs) === 0) persist();
  };
  const onHide = () => {
    if (document.visibilityState === 'hidden') persist();
    else tick();
  };
  const onPageHide = () => persist();
  // Runs after the router has swapped the screen, so a route away pauses at once.
  const onHashChange = () => { if (!done && !root.isConnected) leave(); };
  const interval = setInterval(tick, tickMs);
  document.addEventListener('visibilitychange', onHide);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('hashchange', onHashChange);
  function stop() {
    clearInterval(interval);
    document.removeEventListener('visibilitychange', onHide);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('hashchange', onHashChange);
  }

  if (isTimeUp(state)) {
    // Time ran out while the attempt was saved (or the clock is fast).
    setTimeout(finishNow, 0);
  }
  draw();
  return root;
}

// ---- Results ----------------------------------------------------------------------

function statRow(label, value) {
  return h('li', null, h('div', { class: 'row' },
    h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, label)),
    h('span', { class: 'row-value' }, value)));
}

function compareBlock(record) {
  if (record.mode === 'training' || record.mode === 'warmup') return null;
  const prev = previousOf(store, record);
  if (!prev.length) return h('p', { class: 'footnote' }, t('result.first'));
  const best = prev.reduce((a, b) => (b.correct > a.correct ? b : a));
  return [
    h('h2', { class: 'section-title' }, t('result.compare')),
    h('ul', { class: 'list' },
      statRow(t('result.previous'), scoreText(prev[0])),
      statRow(t('result.best'), scoreText(best))),
  ];
}

function notFound() {
  return h('section', { class: 'page' },
    back(href('exam')),
    emptyState('result.notFound', 'result.notFoundHint'));
}

function modeTitle(record) {
  return record.mode === 'training'
    ? `${t('modes.training.title')} · ${sectionTitle(record.section)}`
    : t(`modes.${record.mode}.title`);
}

export function resultScreen(params) {
  const record = findRecord(store, params[0]);
  if (!record) return notFound();
  if (record.kind === 'drill') return drillResult(record);
  if (params[1] !== undefined) return reviewScreen(record, Number(params[1]));

  const timeText = record.limitMs
    ? t('result.timeOf', { time: formatTime(record.elapsedMs), limit: formatTime(record.limitMs) })
    : formatTime(record.elapsedMs);

  const order = (id) => (EXAM_SECTIONS.includes(id) ? EXAM_SECTIONS.indexOf(id) : 99);
  const sections = Object.entries(record.bySection).sort((a, b) => order(a[0]) - order(b[0]));
  const mistakes = record.mistakes.map((i) => {
    const q = questionOf(record.items[i]);
    const first = q.prompt.split('\n').filter(Boolean).pop() || '';
    return h('li', null, h('a', { class: 'row', href: href('result', record.id, i + 1) },
      h('span', { class: 'row-text' },
        h('span', { class: 'row-title' }, t('result.mistakeItem', { n: i + 1, section: sectionTitle(q.section) })),
        h('span', { class: 'row-desc clamp' }, record.answers[i] === null ? t('result.skipped') : first)),
      h('span', { class: 'mark', dataset: { kind: record.answers[i] === null ? 'skip' : 'wrong' }, 'aria-hidden': 'true' },
        record.answers[i] === null ? '–' : '✕')));
  });

  return h('section', { class: 'page' },
    title(t('result.title')),
    h('p', { class: 'intro' }, modeTitle(record)),
    h('div', { class: 'score-card' },
      h('p', { class: 'score-big' }, t('result.score', { correct: record.correct, total: record.total })),
      h('p', { class: 'score-percent' }, t('result.percent', { n: record.percent })),
      h('div', { class: 'progress big', 'aria-hidden': 'true' },
        h('span', { class: 'progress-fill', style: `width: ${record.percent}%` }))),
    record.timedOut ? h('p', { class: 'note warn' }, t('result.timeUp')) : null,
    h('ul', { class: 'list' }, statRow(t('result.time'), timeText)),
    compareBlock(record),
    sections.length > 1 ? [
      h('h2', { class: 'section-title' }, t('result.bySection')),
      h('ul', { class: 'list' }, sections.map(([id, v]) => h('li', null, h('div', { class: 'row section-row' },
        h('span', { class: 'row-text' },
          h('span', { class: 'row-title' }, sectionTitle(id)),
          h('span', { class: 'progress small', 'aria-hidden': 'true' },
            h('span', { class: 'progress-fill', style: `width: ${(v.correct / v.total) * 100}%` }))),
        h('span', { class: 'row-value' }, t('result.sectionScore', v)))))),
    ] : null,
    h('h2', { class: 'section-title' }, t('result.mistakes')),
    mistakes.length
      ? [h('p', { class: 'footnote' }, t('result.mistakesCount', { wrong: record.wrong, skipped: record.skipped })),
        h('ul', { class: 'list' }, mistakes)]
      : h('p', { class: 'card card-text' }, t('result.noMistakes')),
    h('div', { class: 'actions' },
      h('a', { class: 'button', href: startHref(record.mode, record.section) }, t('result.again')),
      h('a', { class: 'button primary', href: record.mode === 'training' ? href('training') : href('exam') }, t('result.done'))));
}

function reviewScreen(record, n) {
  const index = Math.max(0, Math.min(record.items.length - 1, (n || 1) - 1));
  const q = questionOf(record.items[index]);
  const chosen = record.answers[index];
  const pos = record.mistakes.indexOf(index);
  const prev = pos > 0 ? record.mistakes[pos - 1] : null;
  const next = pos >= 0 && pos < record.mistakes.length - 1 ? record.mistakes[pos + 1] : null;
  return h('section', { class: 'page' },
    back(href('result', record.id)),
    title(t('result.review')),
    h('article', { class: 'question' },
      h('p', { class: 'question-meta' },
        h('span', null, t('result.reviewOf', { n: index + 1, total: record.items.length, section: sectionTitle(q.section) })),
        h('span', null, t('result.level', { n: q.level }))),
      ...prompt(q),
      options(q, { chosen, reveal: true }),
      chosen === null
        ? h('p', { class: 'verdict', dataset: { ok: 'false' } }, `${t('result.noAnswer')} ${t('run.rightIs', { letter: LETTERS[q.answerIndex] })}`)
        : h('p', { class: 'verdict', dataset: { ok: chosen === q.answerIndex ? 'true' : 'false' } },
          chosen === q.answerIndex ? t('run.correct') : `${t('run.wrong')}. ${t('run.rightIs', { letter: LETTERS[q.answerIndex] })}`),
      ...explanation(q)),
    h('div', { class: 'actions' },
      prev !== null
        ? h('a', { class: 'button', href: href('result', record.id, prev + 1) }, t('result.prevMistake'))
        : h('span', { class: 'button', 'aria-disabled': 'true' }, t('result.prevMistake')),
      next !== null
        ? h('a', { class: 'button primary', href: href('result', record.id, next + 1) }, t('result.nextMistake'))
        : h('span', { class: 'button', 'aria-disabled': 'true' }, t('result.nextMistake'))));
}
