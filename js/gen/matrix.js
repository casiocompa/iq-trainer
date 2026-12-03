// Raven-style 3×3 matrices: eight cells are shown, the ninth is the answer.
//
// A cell is plain data (drawn by js/render/matrixSvg.js):
//   { shape, count, size, fill, rotation, position, lines }
//   shape     'circle' | 'square' | 'triangle' | 'hexagon' | 'star' | 'arrow'
//   count     1…5 identical figures
//   size      1 small | 2 medium | 3 large
//   fill      'empty' | 'gray' | 'solid'
//   rotation  0 | 90 | 180 | 270 — visible for triangle and arrow only
//   position  -1 centre, 0…3 corners clockwise from the top-left — visible
//             for a single figure only
//   lines     bitmask of the 8 half-sides of the frame (level 3), else 0
//
// Rules work along the rows:
//   constant      the value is the same inside a row, rows differ
//   progression   the value moves one step from cell to cell
//   distribution  the same three values in every row (and column)
//   overlay       third cell = first OR second / first XOR second (lines)
// Level 1 has one rule, level 2 two rules, level 3 two rules plus an overlay
// of the frame lines. Attributes without a rule are the same in all cells.
//
// The seven wrong options differ from the right one in exactly one
// attribute; no two options look the same (see cellKey).
import { t } from '../i18n.js';
import { buildQuestion, clampLevel, fmt, tp } from './core.js';

const SECTION = 'matrices';
const T = 'gen.matrix';

export const DOMAINS = {
  shape: ['circle', 'square', 'triangle', 'hexagon', 'star', 'arrow'],
  count: [1, 2, 3, 4, 5],
  size: [1, 2, 3],
  fill: ['empty', 'gray', 'solid'],
  rotation: [0, 90, 180, 270],
  position: [0, 1, 2, 3],
};
export const ATTRS = ['shape', 'count', 'size', 'fill', 'rotation', 'position'];
export const ROTATABLE = ['triangle', 'arrow'];
export const CENTER = -1;
export const LINE_COUNT = 8;
export const OPS = {
  or: (a, b) => a | b,
  xor: (a, b) => a ^ b,
  and: (a, b) => a & b,
  minus: (a, b) => a & ~b,
};

const ORDERED = ['count', 'size', 'fill', 'rotation', 'position'];
const CYCLIC = ['rotation', 'position'];
const RULE_TYPES = {
  shape: ['constant', 'distribution'],
  count: ['constant', 'progression', 'distribution'],
  size: ['constant', 'progression', 'distribution'],
  fill: ['constant', 'progression', 'distribution'],
  rotation: ['constant', 'progression', 'distribution'],
  position: ['constant', 'progression', 'distribution'],
};
// Pairs that cannot both carry a rule: only two shapes can be rotated, and a
// position is visible for a single figure only.
const CLASH = [['shape', 'rotation'], ['count', 'position']];

const LEVEL1 = ATTRS.flatMap((attr) => RULE_TYPES[attr].map((type) => `${attr}.${type}`))
  .filter((kind) => kind !== 'rotation.constant' && kind !== 'position.constant');

export const KINDS = {
  1: LEVEL1,
  2: ['constant+distribution', 'constant+progression', 'distribution+distribution',
    'distribution+progression', 'progression+progression'],
  3: ['overlay.or', 'overlay.xor'],
};

// What the cell looks like: two cells with the same key are drawn the same.
export function cellKey(cell) {
  const rotation = ROTATABLE.includes(cell.shape) ? cell.rotation : 0;
  const position = cell.count === 1 && cell.position !== CENTER ? cell.position : 'c';
  return [cell.shape, cell.count, cell.size, cell.fill, rotation, position, cell.lines].join('.');
}

export function bits(mask) {
  let n = 0;
  for (let i = 0; i < LINE_COUNT; i++) if (mask & (1 << i)) n++;
  return n;
}

// --- Solver ---------------------------------------------------------------
// Looks at the eight given cells the way a test-taker does: for every
// attribute, which row rules fit rows 1 and 2 and the start of row 3, and
// what each of them puts into the missing cell.

function fitValues(attr, v) {
  const found = new Set();
  const [a, b, c, d, e, f, g, h] = v;
  if (a === b && b === c && d === e && e === f && g === h) found.add(g);

  const set = new Set([a, b, c]);
  if (set.size === 3 && new Set([d, e, f]).size === 3 && [d, e, f, g, h].every((x) => set.has(x)) && g !== h) {
    found.add([...set].find((x) => x !== g && x !== h));
  }

  if (ORDERED.includes(attr)) {
    const domain = DOMAINS[attr];
    const n = domain.length;
    const cyclic = CYCLIC.includes(attr);
    const idx = v.map((x) => domain.indexOf(x));
    if (idx.every((i) => i >= 0)) {
      const diff = (i, j) => (cyclic ? (((idx[j] - idx[i]) % n) + n) % n : idx[j] - idx[i]);
      const step = diff(0, 1);
      if (step !== 0 && [[1, 2], [3, 4], [4, 5], [6, 7]].every(([i, j]) => diff(i, j) === step)) {
        let next = idx[7] + step;
        if (cyclic) next %= n;
        if (next >= 0 && next < n) found.add(domain[next]);
      }
    }
  }
  return [...found];
}

function fitLines(v) {
  const found = new Set();
  const [a, b, c, d, e, f, g, h] = v;
  if (a === b && b === c && d === e && e === f && g === h) found.add(g);
  for (const op of Object.values(OPS)) {
    if (op(a, b) === c && op(d, e) === f) found.add(op(g, h));
  }
  return [...found];
}

// cells: the eight given cells, row by row → { attr: [possible values] }.
export function solve(cells) {
  const out = {};
  for (const attr of ATTRS) out[attr] = fitValues(attr, cells.map((cell) => cell[attr]));
  out.lines = fitLines(cells.map((cell) => cell.lines));
  return out;
}

// The missing cell, or null when the rules leave more than one answer.
export function solveCell(cells) {
  const found = solve(cells);
  const cell = {};
  for (const attr of [...ATTRS, 'lines']) {
    if (found[attr].length !== 1) return null;
    cell[attr] = found[attr][0];
  }
  return cell;
}

// --- Rules ----------------------------------------------------------------

function domainOf(attr, level) {
  // With the frame of level 3 the figures are drawn smaller: at most four.
  return attr === 'count' && level === 3 ? [1, 2, 3, 4] : DOMAINS[attr];
}

function makeRule(rng, attr, type, level) {
  const domain = domainOf(attr, level);
  const n = domain.length;
  if (type === 'constant') return { attr, type, values: rng.sample(domain, 3) };
  if (type === 'distribution') return { attr, type, values: rng.sample(domain, 3), shift: rng.pick([1, 2]) };

  // progression: index = start + step·column + rowStep·row
  if (CYCLIC.includes(attr)) {
    const step = rng.pick([1, -1]);
    return { attr, type, step, rowStep: rng.pick([step, step, 0, -step]), start: rng.int(0, n - 1), cyclic: true };
  }
  const shapes = [];
  for (const step of n >= 5 ? [1, -1, 2, -2] : [1, -1]) {
    for (const rowStep of [step, 0]) {
      // Steps of two only with equal rows: 1, 3, 5.
      if (Math.abs(step) === 2 && rowStep !== 0) continue;
      const span = 2 * Math.abs(step) + 2 * Math.abs(rowStep);
      if (span <= n - 1) shapes.push({ step, rowStep, span });
    }
  }
  const { step, rowStep, span } = rng.pick(shapes);
  const start = step > 0 ? rng.int(0, n - 1 - span) : rng.int(span, n - 1);
  return { attr, type, step, rowStep, start, cyclic: false };
}

function ruleValue(rule, level, r, c) {
  if (rule.type === 'constant') return rule.values[r];
  if (rule.type === 'distribution') return rule.values[(c + rule.shift * r) % 3];
  const domain = domainOf(rule.attr, level);
  let i = rule.start + rule.step * c + rule.rowStep * r;
  if (rule.cyclic) i = ((i % domain.length) + domain.length) % domain.length;
  return domain[i];
}

function randomMask(rng) {
  const places = rng.sample([0, 1, 2, 3, 4, 5, 6, 7], rng.int(2, 4));
  return places.reduce((mask, i) => mask | (1 << i), 0);
}

// Every row overlaps (so OR and XOR give different pictures) and the result
// is not a copy of one of its parts.
function overlayRule(rng) {
  const op = rng.pick(['or', 'xor']);
  const rows = [];
  while (rows.length < 3) {
    let pair = null;
    for (let i = 0; i < 200 && !pair; i++) {
      const a = randomMask(rng);
      const b = randomMask(rng);
      const res = OPS[op](a, b);
      const n = bits(res);
      if (a !== b && (a & b) && res !== a && res !== b && n >= 2 && n <= 7
        && !rows.some(([x, y, z]) => z === res || (x === a && y === b))) pair = [a, b, res];
    }
    if (!pair) throw new Error('matrices: no overlay row');
    rows.push(pair);
  }
  return { attr: 'lines', type: 'overlay', op, rows };
}

function pickRules(rng, level) {
  if (level === 1) {
    const [attr, type] = rng.pick(KINDS[1]).split('.');
    return [makeRule(rng, attr, type, level)];
  }
  let attrs;
  let types;
  do {
    attrs = rng.sample(ATTRS, 2);
    types = attrs.map((attr) => rng.pick(RULE_TYPES[attr]));
  } while (CLASH.some((pair) => pair.every((a) => attrs.includes(a))) || types.every((x) => x === 'constant'));
  const rules = attrs.map((attr, i) => makeRule(rng, attr, types[i], level));
  if (level === 3) rules.push(overlayRule(rng));
  return rules;
}

function baseCell(rng, rules, level) {
  const ruled = rules.map((rule) => rule.attr);
  const shape = ruled.includes('rotation') ? rng.pick(ROTATABLE) : rng.pick(DOMAINS.shape);
  return {
    shape,
    count: ruled.includes('position') ? 1 : rng.pick(level === 3 ? [1, 1, 2, 3] : [1, 1, 2, 3, 4]),
    size: rng.pick([2, 3]),
    fill: rng.pick(DOMAINS.fill),
    rotation: !ruled.includes('shape') && ROTATABLE.includes(shape) ? rng.pick(DOMAINS.rotation) : 0,
    position: CENTER,
    lines: 0,
  };
}

function buildGrid(base, rules, level) {
  const grid = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const cell = { ...base };
      for (const rule of rules) {
        cell[rule.attr] = rule.type === 'overlay' ? rule.rows[r][c] : ruleValue(rule, level, r, c);
      }
      grid.push(cell);
    }
  }
  return grid;
}

// --- Wrong options ---------------------------------------------------------

function unique(list) {
  return [...new Set(list)];
}

// Candidate cells per attribute, most tempting first: values that stand
// next to the gap or come from the wrong operation, then the rest.
function wrongLists(rng, grid, rules, level) {
  const answer = grid[8];
  const ruled = rules.map((rule) => rule.attr);
  const lists = [];
  const add = (attr, values, weight) => {
    const cells = unique(values).filter((v) => v !== answer[attr]).map((v) => ({ ...answer, [attr]: v }));
    if (cells.length) lists.push({ cells, weight });
  };

  if (ruled.includes('lines')) {
    const a = grid[6].lines;
    const b = grid[7].lines;
    const toggles = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7]).map((i) => answer.lines ^ (1 << i));
    add('lines', [OPS.or(a, b), OPS.xor(a, b), ...toggles.slice(0, 2), b, a, OPS.and(a, b), ...toggles.slice(2)], 2);
  }
  for (const attr of rng.shuffle(ruled.filter((x) => x !== 'lines'))) {
    const near = [grid[7][attr], grid[6][attr], grid[5][attr], grid[2][attr]];
    add(attr, [...near, ...rng.shuffle(domainOf(attr, level))], 2);
  }
  for (const attr of rng.shuffle(ATTRS.filter((x) => !ruled.includes(x)))) {
    if (attr === 'position') continue;
    if (attr === 'count' && ruled.includes('position')) continue;
    if (attr === 'rotation' && !ROTATABLE.includes(answer.shape)) continue;
    let values = rng.shuffle(domainOf(attr, level));
    if (attr === 'shape' && ruled.includes('rotation')) values = ROTATABLE;
    if (attr === 'count') values = values.slice().sort((x, y) => Math.abs(x - answer.count) - Math.abs(y - answer.count));
    add(attr, values, 1);
  }
  return lists;
}

function pickWrong(rng, grid, rules, level) {
  const lists = wrongLists(rng, grid, rules, level);
  const seen = new Set([cellKey(grid[8])]);
  const picked = [];
  let took = true;
  while (picked.length < 7 && took) {
    took = false;
    for (const list of lists) {
      for (let k = 0; k < list.weight && picked.length < 7; k++) {
        let cell = list.cells.shift();
        while (cell && seen.has(cellKey(cell))) cell = list.cells.shift();
        if (!cell) break;
        seen.add(cellKey(cell));
        picked.push(cell);
        took = true;
      }
    }
  }
  return picked;
}

// --- Explanation ------------------------------------------------------------

function valueName(attr, value) {
  return attr === 'count' ? fmt(value) : t(`${T}.value.${attr}.${value}`);
}

function explainRule(rule, grid) {
  const { attr, type } = rule;
  const name = t(`${T}.attr.${attr}`);
  if (type === 'overlay') {
    return `${t(`${T}.explain.overlay.${rule.op}`, { attr: name })} ${
      t(`${T}.explain.overlay.answer`, { n: tp(`${T}.forms.line`, bits(grid[8].lines)) })}`;
  }
  const a = valueName(attr, grid[6][attr]);
  const b = valueName(attr, grid[7][attr]);
  const answer = valueName(attr, grid[8][attr]);
  if (type === 'constant') {
    const values = [0, 3, 6].map((i) => valueName(attr, grid[i][attr])).join(', ');
    return t(`${T}.explain.constant`, { attr: name, values, answer });
  }
  if (type === 'distribution') {
    const values = rule.values.map((v) => valueName(attr, v)).join(', ');
    return t(`${T}.explain.distribution`, { attr: name, values, a, b, answer });
  }
  const dir = rule.step > 0 ? 'up' : 'down';
  const cols = rule.rowStep === 0 ? 'none' : rule.rowStep === rule.step ? 'same' : 'back';
  return [
    t(`${T}.explain.progression.${attr}.${dir}`, { attr: name, d: Math.abs(rule.step) }),
    t(`${T}.explain.cols.${cols}`),
    t(`${T}.explain.progression.answer`, { a, b, answer }),
  ].join(' ');
}

function explain(rules, grid) {
  return [
    t(`${T}.explain.intro.${rules.length}`),
    ...rules.map((rule) => explainRule(rule, grid)),
    t(`${T}.explain.rest`),
  ].join(' ');
}

// --- Generator --------------------------------------------------------------

function kindOf(rules, level) {
  if (level === 1) return `${rules[0].attr}.${rules[0].type}`;
  if (level === 3) return `overlay.${rules[2].op}`;
  return rules.map((rule) => rule.type).sort().join('+');
}

export function generate(rng, level) {
  level = clampLevel(level);
  // A draw is thrown away when the eight cells allow a second reading (for
  // example frame lines that fit two operations with different results).
  for (let attempt = 0; attempt < 40; attempt++) {
    const rules = pickRules(rng, level);
    const grid = buildGrid(baseCell(rng, rules, level), rules, level);
    const solved = solveCell(grid.slice(0, 8));
    if (!solved || cellKey(solved) !== cellKey(grid[8])) continue;
    const wrong = pickWrong(rng, grid, rules, level);
    if (wrong.length < 7) continue;

    const byKey = new Map([grid[8], ...wrong].map((cell) => [cellKey(cell), cell]));
    const question = buildQuestion({
      section: SECTION,
      kind: kindOf(rules, level),
      level,
      rng,
      prompt: t(`${T}.prompt`),
      correct: cellKey(grid[8]),
      wrong: wrong.map(cellKey),
      explanation: explain(rules, grid),
      count: 8,
      meta: { rules, answer: grid[8] },
    });
    question.figure = {
      type: 'matrix',
      frame: level === 3,
      cells: grid.slice(0, 8),
      choices: question.options.map((key) => byKey.get(key)),
    };
    return question;
  }
  throw new Error(`matrices: no valid matrix for seed ${rng.seed}`);
}
