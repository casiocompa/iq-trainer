// Top-level screens: the five tabs plus the attempt and result screens
// (js/modes.js), the exercises (js/attention.js), statistics (js/statsView.js),
// settings (js/settingsView.js) and "buy a coffee" (js/donateView.js).
import { h } from './dom.js';
import { t } from './i18n.js';
import { href } from './router.js';
import { SECTIONS, MODES } from './catalog.js';
import { page, intro, list, emptyState } from './ui.js';
import { hasGenerator } from './gen/index.js';
import { store } from './store.js';
import { modeStart, trainingStart, attemptScreen, resultScreen } from './modes.js';
import { drillSection, drillScreen } from './attention.js';
import { activeList, getHistory, slotOf, remaining, formatTime } from './session.js';
import { weakest } from './stats.js';
import { statsScreen } from './statsView.js';
import { settingsScreen } from './settingsView.js';
import { donateScreen, coffeeLink } from './donateView.js';

const sectionItems = () => SECTIONS.map((s) => ({
  titleKey: `sections.${s.id}.title`,
  descKey: `sections.${s.id}.desc`,
  icon: s.icon,
  href: href('training', s.id),
}));

const modeItems = () => MODES.map((m) => ({
  titleKey: `modes.${m.id}.title`,
  descKey: `modes.${m.id}.desc`,
  icon: m.icon,
  href: m.id === 'training' ? href('training') : href('exam', m.id),
}));

function soon() {
  return emptyState('common.soon', 'common.soonHint');
}

function activeHref(a) {
  return a.mode === 'training' ? href('attempt', 'training', a.section) : href('attempt', a.mode);
}

function activeItems() {
  return activeList(store).map((a) => {
    const left = remaining(a);
    const answered = a.answers.filter((x) => x !== null).length;
    const title = a.mode === 'training'
      ? `${t('modes.training.title')} · ${t(`sections.${a.section}.title`)}`
      : t(`modes.${a.mode}.title`);
    const desc = left === null
      ? t('mode.resumeUntimed', { answered, total: a.items.length })
      : t('mode.resumeTimed', { answered, total: a.items.length, time: formatTime(left) });
    return h('li', { dataset: { slot: slotOf(a.mode, a.section) } }, h('a', { class: 'row', href: activeHref(a) },
      h('span', { class: 'row-text' },
        h('span', { class: 'row-title' }, title),
        h('span', { class: 'row-desc' }, desc)),
      h('span', { class: 'badge accent' }, t('mode.resume'))));
  });
}

export const home = {
  titleKey: 'nav.home',
  render() {
    const active = activeItems();
    return page('app.name',
      active.length ? [
        h('h2', { class: 'section-title' }, t('home.resumeTitle')),
        h('ul', { class: 'list' }, active),
      ] : null,
      h('div', { class: 'hero' },
        h('p', { class: 'hero-title' }, t('home.greeting')),
        h('p', { class: 'hero-text' }, t('home.intro'))),
      h('div', { class: 'actions' },
        h('a', { class: 'button primary', href: href('exam') }, t('home.startExam')),
        h('a', { class: 'button', href: href('training') }, t('home.startTraining'))),
      h('h2', { class: 'section-title' }, t('home.quickTitle')),
      list(modeItems()),
      h('p', { class: 'coffee' }, coffeeLink()));
  },
};

export const training = {
  titleKey: 'nav.training',
  render(params) {
    const section = SECTIONS.find((s) => s.id === params[0]);
    if (section && hasGenerator(section.id)) return trainingStart(section.id, params.slice(1));
    if (section && (section.id === 'attention' || section.id === 'memory')) return drillSection(section.id, params.slice(1));
    if (section) {
      return h('section', { class: 'page' },
        h('a', { class: 'back', href: href('training') }, t('common.back')),
        h('h1', { class: 'large-title', tabindex: '-1' }, t(`sections.${section.id}.title`)),
        soon());
    }
    // Weak sections first: the ones with the lowest share of right answers.
    const weak = weakest(getHistory(store), 3);
    return page('training.title', intro('training.intro'),
      weak.length ? [
        h('h2', { class: 'section-title' }, t('training.weakTitle')),
        list(weak.map((w) => ({
          titleKey: `sections.${w.section}.title`,
          desc: t('stats.accuracyOf', { p: w.accuracy }),
          icon: SECTIONS.find((s) => s.id === w.section).icon,
          href: href('training', w.section),
        }))),
        h('h2', { class: 'section-title' }, t('training.allTitle')),
      ] : null,
      list(sectionItems()));
  },
};

export const exam = {
  titleKey: 'nav.exam',
  render(params) {
    const mode = MODES.find((m) => m.id === params[0]);
    if (mode && mode.id !== 'training') return modeStart(mode.id);
    if (mode) return training.render([]);
    return page('exam.title', intro('exam.intro'), list(modeItems()));
  },
};

export const stats = {
  titleKey: 'nav.stats',
  render: statsScreen,
};

export const attempt = {
  titleKey: 'run.progress',
  render: attemptScreen,
};

// A running attention or memory exercise (js/attention.js).
export const drill = {
  titleKey: 'nav.training',
  render: drillScreen,
};

export const result = {
  titleKey: 'result.title',
  render: resultScreen,
};

// "Buy a coffee" (js/donateView.js), linked from Home and Settings.
export const donate = {
  titleKey: 'donate.title',
  render: donateScreen,
};

export const settings = {
  titleKey: 'nav.settings',
  render: settingsScreen,
};
