// "Buy a coffee" screen (plan session 9): a light, optional thank-you.
// For each wallet of js/config.js: the network, a QR code of the address
// (own generator, js/qr.js), the address itself and a Copy button, with the
// warning to send only in that network. No wallets → "soon".
// Route: #/donate, or #/donate/settings to come back to Settings.
import { h } from './dom.js';
import { t } from './i18n.js';
import { href } from './router.js';
import { emptyState } from './ui.js';
import { WALLETS, walletList } from './config.js';
import { encode, toSvg } from './qr.js';

// The QR code as an <img> with an SVG data URL (no innerHTML). The SVG has
// its own white backing, so it stays dark-on-light in the dark theme.
export function qrImage(address, label) {
  const svgText = toSvg(encode(address, { ecl: 'M' }), { size: 200, margin: 4 });
  return h('img', {
    class: 'qr',
    src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`,
    alt: label,
    width: 200,
    height: 200,
    decoding: 'async',
  });
}

async function copyText(text, field) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) {
    // fall through to the selection fallback
  }
  try {
    field.focus();
    field.select();
    field.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    field.setSelectionRange(0, 0);
    field.blur();
    return ok;
  } catch (e) {
    return false;
  }
}

function walletCard(wallet) {
  const status = h('p', { class: 'copy-status', role: 'status', 'aria-live': 'polite' });
  // A read-only field: selectable by hand, and the copy fallback needs it.
  const field = h('textarea', {
    class: 'address', readonly: true, rows: 2, spellcheck: 'false', autocapitalize: 'off',
    'aria-label': t('donate.addressOf', { network: wallet.network }),
  });
  field.value = wallet.address;
  let timer = null;
  const button = h('button', {
    class: 'button primary wide', type: 'button',
    onclick: async () => {
      const ok = await copyText(wallet.address, field);
      status.textContent = ok ? t('donate.copied') : t('donate.copyFailed');
      status.dataset.state = ok ? 'ok' : 'error';
      clearTimeout(timer);
      timer = setTimeout(() => { status.textContent = ''; }, 3000);
    },
  }, t('donate.copy'));
  return h('article', { class: 'card wallet', dataset: { network: wallet.network } },
    h('h2', { class: 'wallet-network' }, wallet.network),
    h('div', { class: 'qr-wrap' }, qrImage(wallet.address, t('donate.qrOf', { network: wallet.network }))),
    field,
    button,
    status,
    h('p', { class: 'note warn' }, t('donate.networkWarning', { network: wallet.network })));
}

export function donateScreen(params = []) {
  const backTo = params[0] === 'settings' ? href('settings') : href('home');
  const wallets = walletList(WALLETS);
  return h('section', { class: 'page donate' },
    h('a', { class: 'back', href: backTo }, t('common.back')),
    h('h1', { class: 'large-title', tabindex: '-1' }, t('donate.title')),
    h('p', { class: 'intro' }, t('donate.intro')),
    wallets.length
      ? h('div', { class: 'wallets' }, wallets.map(walletCard))
      : emptyState('donate.soon', 'donate.soonHint'),
    h('p', { class: 'footnote' }, t('donate.footnote')));
}

// The small link at the bottom of Home and in Settings.
export function coffeeLink(from) {
  return h('a', { class: 'coffee-link', href: from ? href('donate', from) : href('donate') }, t('donate.button'));
}
