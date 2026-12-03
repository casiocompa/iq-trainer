// Translation lookup: t('nav.home'), t('tests.summary', { passed: 3 }).
// Missing keys return the key itself and warn once, so a gap is visible
// on screen instead of an empty label.
import uk from '../i18n/uk.js';

const dictionaries = { uk };
let current = uk;
const warned = new Set();

export function setLocale(code) {
  if (!dictionaries[code]) throw new Error(`Unknown locale: ${code}`);
  current = dictionaries[code];
}

export function locale() {
  return Object.keys(dictionaries).find((k) => dictionaries[k] === current);
}

export function has(key) {
  return typeof lookup(key) === 'string';
}

export function t(key, params) {
  const value = lookup(key);
  if (typeof value !== 'string') {
    if (!warned.has(key)) {
      warned.add(key);
      console.warn(`i18n: missing key "${key}"`);
    }
    return key;
  }
  if (!params) return value;
  return value.replace(/\{(\w+)\}/g, (m, name) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m);
}

function lookup(key) {
  return key.split('.').reduce((node, part) =>
    (node && typeof node === 'object' ? node[part] : undefined), current);
}
