// Shared building blocks of iOS-style screens.
import { h } from './dom.js';
import { icon } from './icons.js';
import { t } from './i18n.js';

export function page(titleKey, ...content) {
  return h('section', { class: 'page' },
    h('h1', { class: 'large-title', tabindex: '-1' }, t(titleKey)),
    ...content);
}

export function intro(key) {
  return h('p', { class: 'intro' }, t(key));
}

// Grouped inset list. Each item: { titleKey, descKey | desc, icon, href, badgeKey }.
export function list(items, label) {
  return h('ul', { class: 'list', 'aria-label': label || null },
    items.map((item) => h('li', null, row(item))));
}

function row({ titleKey, descKey, desc, icon: iconName, href, badgeKey }) {
  const body = [
    iconName ? h('span', { class: 'row-icon' }, icon(iconName)) : null,
    h('span', { class: 'row-text' },
      h('span', { class: 'row-title' }, t(titleKey)),
      desc || descKey ? h('span', { class: 'row-desc' }, desc || t(descKey)) : null),
    badgeKey ? h('span', { class: 'badge' }, t(badgeKey)) : null,
  ];
  if (href) {
    return h('a', { class: 'row', href },
      ...body, icon('chevron', 'icon chevron'));
  }
  return h('div', { class: 'row' }, ...body);
}

export function emptyState(titleKey, hintKey, iconName) {
  return h('div', { class: 'empty' },
    iconName ? icon(iconName, 'icon empty-icon') : null,
    h('p', { class: 'empty-title' }, t(titleKey)),
    hintKey ? h('p', { class: 'empty-hint' }, t(hintKey)) : null);
}
