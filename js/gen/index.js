// Registry of question generators, keyed by section id (js/catalog.js).
// createQuestion('series', 2, 12345) always returns the same question.
import { createRng } from '../rng.js';
import { LEVELS, clampLevel } from './core.js';
import * as series from './series.js';
import * as arithmetic from './arithmetic.js';
import * as logic from './logic.js';
import * as verbal from './verbal.js';
import * as matrices from './matrix.js';

export { LEVELS };

export const GENERATORS = { series, arithmetic, logic, verbal, matrices };

export function hasGenerator(section) {
  return Object.prototype.hasOwnProperty.call(GENERATORS, section);
}

export function createQuestion(section, level, seed) {
  if (!hasGenerator(section)) throw new Error(`No generator for section "${section}"`);
  return GENERATORS[section].generate(createRng(seed), clampLevel(level));
}
