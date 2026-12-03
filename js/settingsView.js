// The Settings screen (plan session 8): version, export and import of the
// history as a JSON file, reset of the statistics with a confirmation;
// session 9: the anonymous statistics switch and the "buy a coffee" link.
// The file logic is in js/backup.js.
import { h } from './dom.js';
import { t } from './i18n.js';
import { store, SCHEMA_VERSION } from './store.js';
import { page } from './ui.js';
import { APP_VERSION } from './version.js';
import { getHistory, HISTORY_LIMIT } from './session.js';
import { exportPayload, backupFileName, parseBackup, mergeHistory, MAX_IMPORT_BYTES } from './backup.js';
import { analytics } from './analytics.js';
import { href } from './router.js';
import { icon } from './icons.js';

function infoRow(title, value) {
  return h('li', null, h('div', { class: 'row' },
    h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, title)),
    h('span', { class: 'row-value' }, value)));
}

function actionRow(text, onclick, { danger = false, disabled = false } = {}) {
  return h('li', null, h('button', {
    class: danger ? 'row row-button danger' : 'row row-button', type: 'button', onclick, disabled,
  }, h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, text))));
}

// Touch devices get the share sheet (iOS saves the file from there);
// a computer downloads the file.
async function saveFile(text, name) {
  const blob = new Blob([text], { type: 'application/json' });
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if (coarse && typeof File === 'function' && navigator.canShare) {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'cancelled';
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'saved';
}

// iOS-style switch: a checkbox with role="switch" inside a row-sized label.
function switchRow(text, checked, onchange, { disabled = false } = {}) {
  const input = h('input', {
    type: 'checkbox', role: 'switch', class: 'switch-input', checked, disabled,
  });
  input.addEventListener('change', () => onchange(input.checked));
  return h('li', null, h('label', { class: disabled ? 'row switch-row disabled' : 'row switch-row' },
    h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, text)),
    input,
    h('span', { class: 'switch', 'aria-hidden': 'true' })));
}

export function settingsScreen() {
  const root = h('div', { class: 'page-part' });
  let confirming = false;
  let status = null; // { kind: 'ok' | 'error', text }

  const fileInput = h('input', {
    type: 'file', accept: 'application/json,.json', class: 'visually-hidden', tabindex: '-1', 'aria-hidden': 'true',
  });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      status = { kind: 'error', text: t('settings.importError.size', { mb: Math.round(MAX_IMPORT_BYTES / 1048576) }) };
      draw();
      return;
    }
    let text;
    try {
      text = await file.text();
    } catch (e) {
      status = { kind: 'error', text: t('settings.importError.json') };
      draw();
      return;
    }
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      status = { kind: 'error', text: t(`settings.importError.${parsed.error}`) };
    } else {
      const { history, added, dropped } = mergeHistory(getHistory(store), parsed.records);
      store.set('history', history);
      if (!store.persistent) {
        // The write did not fit into the storage: the data lives only until reload.
        status = { kind: 'error', text: t('settings.importError.storage') };
      } else if (dropped) {
        status = { kind: 'error', text: t('settings.importedFull', { n: added, dropped, limit: HISTORY_LIMIT }) };
      } else {
        status = { kind: 'ok', text: added ? t('settings.imported', { n: added }) : t('settings.importedNone') };
      }
    }
    draw();
  });

  async function exportNow() {
    const history = getHistory(store);
    const result = await saveFile(JSON.stringify(exportPayload(history), null, 1), backupFileName());
    if (result !== 'cancelled') {
      status = { kind: 'ok', text: t('settings.exported', { n: history.length }) };
      draw();
    }
  }

  function resetNow() {
    store.remove('history');
    confirming = false;
    status = { kind: 'ok', text: t('settings.resetDone') };
    draw();
  }

  function draw() {
    const count = getHistory(store).length;
    root.replaceChildren(...[
      h('h2', { class: 'section-title' }, t('settings.storage')),
      h('ul', { class: 'list' },
        infoRow(t('settings.saved'), String(count)),
        actionRow(t('settings.export'), exportNow, { disabled: !count }),
        actionRow(t('settings.import'), () => fileInput.click())),
      h('p', { class: 'footnote' }, t('settings.storageHint')),
      status ? h('p', { class: `note ${status.kind === 'ok' ? 'info' : 'warn'}`, role: 'status' }, status.text) : null,
      confirming
        ? h('div', { class: 'card confirm', role: 'alert' },
          h('p', { class: 'card-title' }, t('settings.resetTitle')),
          h('p', { class: 'card-text' }, t('settings.resetText', { n: count })),
          h('div', { class: 'actions' },
            h('button', { class: 'button', type: 'button', onclick: () => { confirming = false; draw(); } }, t('settings.resetNo')),
            h('button', { class: 'button danger', type: 'button', onclick: resetNow }, t('settings.resetYes'))))
        : h('ul', { class: 'list' },
          actionRow(t('settings.reset'), () => { confirming = true; status = null; draw(); }, { danger: true, disabled: !count })),
      fileInput,
      h('h2', { class: 'section-title' }, t('settings.privacy')),
      h('ul', { class: 'list' }, switchRow(
        t('settings.analytics'),
        analytics.configured() && analytics.preference(),
        (on) => analytics.setEnabled(on),
        { disabled: !analytics.configured() })),
      h('p', { class: 'footnote' }, t(analytics.configured() ? 'settings.analyticsHint' : 'settings.analyticsOff')),
      h('h2', { class: 'section-title' }, t('settings.about')),
      h('ul', { class: 'list' },
        infoRow(t('settings.version'), `${APP_VERSION} · s${SCHEMA_VERSION}`),
        h('li', null, h('a', { class: 'row', href: href('donate', 'settings') },
          h('span', { class: 'row-text' }, h('span', { class: 'row-title' }, t('donate.button'))),
          icon('chevron', 'icon chevron')))),
    ].filter(Boolean));
    const focusTarget = root.querySelector('.confirm .button');
    if (focusTarget) focusTarget.focus();
  }

  draw();
  return page('settings.title', root);
}
