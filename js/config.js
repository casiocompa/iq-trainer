// Settings the author fills in before a release. With an empty counter code
// the app sends no statistics at all, and with an empty wallet list the
// "Buy a coffee" screen says "soon". Filled in for the 1.0.0 release.
//
// 1. Anonymous statistics (GoatCounter, https://www.goatcounter.com):
//    create a site there and put its code here. For the site
//    https://iq-trainer.goatcounter.com the code is 'iq-trainer'.
//    `endpoint` is only for a counter at another address (a full URL of its
//    /count path); leave it empty for GoatCounter.
//
// 2. Wallets for donations: only PUBLIC addresses, one entry per network,
//    for example
//      { network: 'USDT · TRC20', address: 'T…' },
//      { network: 'Bitcoin', address: 'bc1…' },
//    The network name is shown as is, together with the warning to send only
//    in that network. Never put passwords, private keys or seed phrases here.
//
// Remember: bump CACHE_VERSION in sw.js after editing, or installed copies
// keep the old file.

export const ANALYTICS = {
  goatcounter: 'iq-trainer',
  endpoint: '',
};

export const WALLETS = [
  { network: 'USDT · TRC20', address: 'TYyCfJZGDPTytu6cRR514RpL6vyhLhrorx' },
  { network: 'Bitcoin', address: 'bc1qlxx5dtu7052jm6hzywsyasa2l2n8ldnenfpfq6' },
  { network: 'Ethereum · BNB Chain · Arbitrum', address: '0x0255FAb0BebA51827928243Fa49F2FF0198aCE83' },
  { network: 'Solana', address: 'DanXerJQmgpV6rkRysfQWkwsGWjRKEbbBSGvHXmHKn1U' },
];

// The URL events go to, or '' when statistics are not configured.
export function countEndpoint(config = ANALYTICS) {
  if (!config) return '';
  if (config.endpoint) return String(config.endpoint);
  const code = String(config.goatcounter || '').trim();
  if (!/^[a-z0-9-]+$/i.test(code)) return '';
  return `https://${code.toLowerCase()}.goatcounter.com/count`;
}

// Wallets with both fields filled in.
export function walletList(list = WALLETS) {
  return (Array.isArray(list) ? list : [])
    .filter((w) => w && String(w.network || '').trim() && String(w.address || '').trim())
    .map((w) => ({ network: String(w.network).trim(), address: String(w.address).trim() }));
}
