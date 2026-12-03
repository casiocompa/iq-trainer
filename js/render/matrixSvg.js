// Draws matrix cells (js/gen/matrix.js) as SVG. Everything is painted with
// currentColor, so the picture follows the text colour of the theme: the
// "gray" fill is the same colour at reduced opacity.
//   matrixSvg(figure)  → the 3×3 grid with the ninth cell marked "?"
//   cellSvg(cell)      → one cell, for the answer options
import { t } from '../i18n.js';
import { ROTATABLE, CENTER, LINE_COUNT } from '../gen/matrix.js';

const NS = 'http://www.w3.org/2000/svg';
export const CELL = 100;
const GAP = 6;
const STROKE = 2.6;
// With the frame of level 3 the figures shrink to stay clear of its lines.
const FRAMED_SCALE = 0.74;
const SIZE_FACTOR = { 1: 0.55, 2: 0.78, 3: 1 };

// Centres of the figures and their largest radius, by count.
const LAYOUTS = {
  1: { r: 30, at: [[50, 50]] },
  2: { r: 18, at: [[29, 50], [71, 50]] },
  3: { r: 18, at: [[50, 29], [28, 70], [72, 70]] },
  4: { r: 18, at: [[29, 29], [71, 29], [29, 71], [71, 71]] },
  5: { r: 14, at: [[26, 26], [74, 26], [50, 50], [26, 74], [74, 74]] },
};
// A single figure in a corner: clockwise from the top-left.
const CORNERS = { r: 19, at: [[28, 28], [72, 28], [72, 72], [28, 72]] };

// The frame: 8 half-sides, clockwise from the top-left corner.
const FRAME = [[9, 9], [50, 9], [91, 9], [91, 50], [91, 91], [50, 91], [9, 91], [9, 50]];

// Outlines on a unit circle, pointing up.
const star = Array.from({ length: 10 }, (_, i) => {
  const a = (Math.PI / 5) * i - Math.PI / 2;
  const r = i % 2 ? 0.48 : 1.1;
  return [r * Math.cos(a), r * Math.sin(a)];
});
const hexagon = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i;
  return [1.05 * Math.cos(a), 1.05 * Math.sin(a)];
});
const OUTLINES = {
  square: [[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]],
  triangle: [[0, -0.9], [1, 0.8], [-1, 0.8]],
  hexagon,
  star,
  arrow: [[0, -1], [0.85, -0.05], [0.33, -0.05], [0.33, 1], [-0.33, 1], [-0.33, -0.05], [-0.85, -0.05]],
};

function el(tag, attrs, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value !== null && value !== undefined) node.setAttribute(name, String(value));
  }
  node.append(...children.filter(Boolean));
  return node;
}

const round = (n) => Math.round(n * 100) / 100;

function paint(fill, strokeWidth) {
  return {
    fill: fill === 'empty' ? 'none' : 'currentColor',
    'fill-opacity': fill === 'gray' ? 0.35 : null,
    stroke: 'currentColor',
    'stroke-width': round(strokeWidth),
    'stroke-linejoin': 'round',
  };
}

function shapeNode(cell, cx, cy, r, strokeWidth) {
  const style = paint(cell.fill, strokeWidth);
  if (cell.shape === 'circle') return el('circle', { cx, cy, r: round(r * 0.95), ...style });
  const turn = ROTATABLE.includes(cell.shape) ? (cell.rotation * Math.PI) / 180 : 0;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const points = OUTLINES[cell.shape]
    .map(([x, y]) => `${round(cx + (x * cos - y * sin) * r)},${round(cy + (x * sin + y * cos) * r)}`)
    .join(' ');
  return el('polygon', { points, ...style });
}

// The drawing of one cell inside a 100×100 box.
function cellGroup(cell, frame) {
  const scale = frame ? FRAMED_SCALE : 1;
  const single = cell.count === 1 && cell.position !== CENTER;
  const layout = single ? { r: CORNERS.r, at: [CORNERS.at[cell.position]] } : LAYOUTS[cell.count];
  const r = layout.r * SIZE_FACTOR[cell.size];
  const figures = el('g', frame ? { transform: `translate(50 50) scale(${scale}) translate(-50 -50)` } : null,
    ...layout.at.map(([cx, cy]) => shapeNode(cell, cx, cy, r, STROKE / scale)));

  const lines = [];
  for (let i = 0; i < LINE_COUNT; i++) {
    if (!(cell.lines & (1 << i))) continue;
    const [x1, y1] = FRAME[i];
    const [x2, y2] = FRAME[(i + 1) % LINE_COUNT];
    lines.push(el('line', { x1, y1, x2, y2, stroke: 'currentColor', 'stroke-width': 4, 'stroke-linecap': 'round' }));
  }
  return el('g', null, ...lines, figures);
}

function label(node, text) {
  if (text) {
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', text);
  } else {
    node.setAttribute('aria-hidden', 'true');
  }
  node.setAttribute('focusable', 'false');
  return node;
}

// One cell as its own picture (an answer option).
export function cellSvg(cell, { frame = false, label: text = null } = {}) {
  return label(el('svg', { viewBox: `0 0 ${CELL} ${CELL}`, class: 'matrix-cell' }, cellGroup(cell, frame)), text);
}

// The grid: figure.cells are the eight given cells, row by row.
export function matrixSvg(figure, { label: text = t('gen.matrix.aria') } = {}) {
  const side = CELL * 3 + GAP * 2;
  const root = el('svg', { viewBox: `0 0 ${side} ${side}`, class: 'matrix-grid' });
  for (let i = 0; i < 9; i++) {
    const x = (i % 3) * (CELL + GAP);
    const y = Math.floor(i / 3) * (CELL + GAP);
    const cell = figure.cells[i];
    const box = el('rect', {
      x: 1, y: 1, width: CELL - 2, height: CELL - 2, rx: 10, fill: 'none',
      stroke: 'currentColor', 'stroke-width': 1.5,
      'stroke-opacity': cell ? 0.22 : 0.55, 'stroke-dasharray': cell ? null : '6 6',
    });
    const inside = cell
      ? cellGroup(cell, figure.frame)
      : el('text', {
        x: CELL / 2, y: CELL / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central',
        'font-size': 44, 'font-weight': 600, fill: 'currentColor', 'fill-opacity': 0.55,
      }, document.createTextNode(t('gen.matrix.missing')));
    root.append(el('g', { transform: `translate(${x} ${y})` }, box, inside));
  }
  return label(root, text);
}
