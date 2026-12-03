// The Statistics screen (plan session 8): KOT score chart, accuracy and time
// per section, the three weakest sections, the exercises and the latest
// attempts. Numbers come from js/stats.js.
import { h } from './dom.js';
import { t } from './i18n.js';
import { href } from './router.js';
import { store } from './store.js';
import { page, emptyState } from './ui.js';
import { icon } from './icons.js';
import { SECTIONS } from './catalog.js';
import { getHistory } from './session.js';
import { kotPoints, sectionStats, weakest, overview, drillBests, isDrill } from './stats.js';
import { scoreChart } from './render/chartSvg.js';

const RECENT = 10;
const sectionIcon = (id) => (SECTIONS.find((s) => s.id === id) || {}).icon;
const shortDate = () => new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'short' });
const seconds = (ms) => t('stats.seconds', { s: (ms / 1000).toFixed(ms < 10000 ? 1 : 0).replace('.', ',') });

function heading(key) {
  return h('h2', { class: 'section-title' }, t(key));
}

function bar(percent) {
  return h('span', { class: 'progress small', 'aria-hidden': 'true' },
    h('span', { class: 'progress-fill', style: `width: ${Math.max(0, Math.min(100, percent))}%` }));
}

function overviewCard(o) {
  const cell = (value, key) => h('div', { class: 'metric' },
    h('span', { class: 'metric-value' }, value),
    h('span', { class: 'metric-label' }, t(key)));
  return h('div', { class: 'metrics' },
    cell(String(o.attempts), 'stats.attempts'),
    cell(String(o.answered), 'stats.answered'),
    cell(o.accuracy === null ? '—' : `${o.accuracy}%`, 'stats.accuracy'));
}

function kotBlock(history) {
  const points = kotPoints(history);
  if (!points.length) {
    return h('div', { class: 'card' },
      h('p', { class: 'card-title' }, t('stats.kotEmpty')),
      h('p', { class: 'card-text' }, t('stats.kotEmptyHint')),
      h('div', { class: 'actions one' },
        h('a', { class: 'button', href: href('exam', 'kot') }, t('stats.kotStart'))));
  }
  // Dates under the axis; attempts of one day get the time instead.
  const day = shortDate();
  const time = new Intl.DateTimeFormat('uk', { hour: '2-digit', minute: '2-digit' });
  const sameDay = day.format(new Date(points[0].finishedAt)) === day.format(new Date(points[points.length - 1].finishedAt));
  const fmt = sameDay && points.length > 1 ? time : day;
  const values = points.map((p) => p.correct);
  const max = Math.max(...points.map((p) => p.total));
  const last = points[points.length - 1];
  const best = points.reduce((a, b) => (b.correct > a.correct ? b : a));
  const caption = t('stats.kotCaption', {
    last: t('mode.scoreOf', { correct: last.correct, total: last.total }),
    best: t('mode.scoreOf', { correct: best.correct, total: best.total }),
  });
  return h('div', { class: 'card chart-card' },
    h('p', { class: 'card-text' }, t('stats.kotCount', { n: points.length })),
    scoreChart(values, {
      max,
      firstLabel: fmt.format(new Date(points[0].finishedAt)),
      lastLabel: fmt.format(new Date(last.finishedAt)),
      label: `${t('stats.kotTitle')}: ${values.join(', ')}. ${caption}`,
    }),
    h('p', { class: 'card-text' }, caption));
}

function sectionRow(s, linkToTraining) {
  const desc = s.total
    ? [s.avgMs !== null ? t('stats.perQuestion', { time: seconds(s.avgMs) }) : null,
      t('stats.answersOf', { n: s.total })].filter(Boolean).join(' · ')
    : t('stats.notTried');
  const body = [
    h('span', { class: 'row-icon' }, icon(sectionIcon(s.section))),
    h('span', { class: 'row-text' },
      h('span', { class: 'row-title' }, t(`sections.${s.section}.title`)),
      h('span', { class: 'row-desc' }, desc),
      s.total ? bar(s.accuracy) : null),
    s.total ? h('span', { class: 'row-value' }, `${s.accuracy}%`) : null,
  ];
  if (!linkToTraining) return h('li', null, h('div', { class: 'row' }, ...body));
  return h('li', null, h('a', { class: 'row', href: href('training', s.section) }, ...body, icon('chevron', 'icon chevron')));
}

function drillBlock(history) {
  const b = drillBests(history);
  const rows = [];
  if (b.schulte) rows.push(['schulte', seconds(b.schulte.elapsedMs)]);
  if (b.proof) rows.push(['proof', `${b.proof.percent}%`]);
  if (b.words) rows.push(['words', t('mode.scoreOf', { correct: b.words.correct, total: b.words.total })]);
  if (!rows.length) return null;
  return [
    heading('stats.drillsTitle'),
    h('ul', { class: 'list' }, rows.map(([mode, value]) => h('li', null,
      h('a', { class: 'row', href: href('result', b[mode].id) },
        h('span', { class: 'row-text' },
          h('span', { class: 'row-title' }, t(`modes.${mode}.title`)),
          h('span', { class: 'row-desc' }, t(`stats.best.${mode}`))),
        h('span', { class: 'row-value' }, value),
        icon('chevron', 'icon chevron'))))),
  ];
}

function recentBlock(history) {
  const list = history.slice(-RECENT).reverse();
  const date = new Intl.DateTimeFormat('uk', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const name = (r) => {
    if (r.mode === 'training') return `${t('modes.training.title')} · ${t(`sections.${r.section}.title`)}`;
    return t(`modes.${r.mode}.title`);
  };
  const value = (r) => (isDrill(r) && r.mode === 'schulte' ? seconds(r.elapsedMs) : `${r.percent}%`);
  return [
    heading('stats.recent'),
    h('ul', { class: 'list' }, list.map((r) => h('li', null, h('a', { class: 'row', href: href('result', r.id) },
      h('span', { class: 'row-text' },
        h('span', { class: 'row-title' }, name(r)),
        h('span', { class: 'row-desc' }, t('stats.recentItem', {
          score: isDrill(r) && r.mode === 'schulte'
            ? t('stats.errorsOf', { n: r.errors || 0 })
            : t('mode.scoreOf', { correct: r.correct, total: r.total }),
          date: date.format(new Date(r.finishedAt)),
        }))),
      h('span', { class: 'row-value' }, value(r)),
      icon('chevron', 'icon chevron'))))),
  ];
}

export function statsScreen() {
  const history = getHistory(store);
  if (!history.length) {
    return page('stats.title',
      emptyState('stats.empty', 'stats.emptyHint', 'stats'),
      h('div', { class: 'actions one' },
        h('a', { class: 'button primary', href: href('exam', 'kot') }, t('stats.kotStart')),
        h('a', { class: 'button', href: href('training') }, t('home.startTraining'))));
  }
  const o = overview(history);
  const sections = sectionStats(history);
  const weak = weakest(history, 3);
  return page('stats.title',
    overviewCard(o),
    heading('stats.kotTitle'),
    kotBlock(history),
    weak.length ? [
      heading('stats.weakTitle'),
      h('p', { class: 'footnote' }, t('stats.weakHint')),
      h('ul', { class: 'list' }, weak.map((s) => sectionRow(s, true))),
    ] : null,
    o.attempts ? [
      heading('stats.sectionsTitle'),
      h('ul', { class: 'list' }, sections.map((s) => sectionRow(s, false))),
      h('p', { class: 'footnote' }, t('stats.timeHint')),
    ] : null,
    drillBlock(history),
    recentBlock(history));
}
