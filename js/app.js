// Entry point: tab bar, hash router, service worker registration.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';
import { register, start, onRoute, href } from './router.js';
import { store } from './store.js';
import * as screens from './screens.js';
import { initAnalytics } from './analytics.js';

const TABS = ['home', 'training', 'exam', 'stats', 'settings'];

function buildTabbar() {
  // Phone and tablet: a bottom tab bar. Computer (css/app.css): the same
  // nav becomes a sidebar left of the column, with the app name on top.
  return h('nav', { class: 'tabbar', 'aria-label': t('nav.label') },
    h('span', { class: 'tabbar-brand', 'aria-hidden': 'true' }, t('app.name')),
    TABS.map((name) => h('a', { class: 'tab', href: href(name), dataset: { tab: name } },
      icon(name, 'icon tab-icon'),
      h('span', { class: 'tab-label' }, t(`nav.${name}`)))));
}

function init() {
  store.migrate();
  document.documentElement.lang = 'uk';

  const view = h('main', { class: 'view', id: 'view' });
  const tabbar = buildTabbar();
  document.getElementById('app').replaceChildren(view, tabbar);

  TABS.forEach((name) => register(name, screens[name]));
  register('attempt', screens.attempt);
  register('result', screens.result);
  register('drill', screens.drill);
  register('donate', screens.donate);

  let first = true;
  onRoute((route, screen) => {
    // The question screen is full-screen: no tab bar (css: [data-screen]).
    document.body.dataset.screen = route.name;
    let node;
    try {
      node = screen.render(route.params);
    } catch (err) {
      // A screen that cannot draw its data must not leave a blank page.
      console.error(err);
      node = screens.home.render([]);
    }
    view.replaceChildren(node);
    view.scrollTop = 0;
    window.scrollTo(0, 0);
    document.title = route.name === 'home' || route.name === 'attempt' || route.name === 'drill'
      ? t('app.name')
      : `${t(screen.titleKey)} · ${t('app.name')}`;
    tabbar.querySelectorAll('.tab').forEach((tab) => {
      if (tab.dataset.tab === route.name) tab.setAttribute('aria-current', 'page');
      else tab.removeAttribute('aria-current');
    });
    // Move focus to the new heading for screen readers, but not on first paint.
    if (!first) {
      const heading = view.querySelector('h1');
      if (heading) heading.focus({ preventScroll: true });
    }
    first = false;
  });
  start();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((err) => {
      console.warn('Service worker registration failed', err);
    });
  });
}

init();
initAnalytics();
registerServiceWorker();
