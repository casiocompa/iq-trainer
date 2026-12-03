// Score chart as inline SVG, no libraries. The chart redraws itself when its
// box changes width (ResizeObserver), so the SVG coordinates are real pixels
// and the labels keep their size on a phone and on a computer.
// Colours come from CSS classes (css/app.css .chart-*), never fixed values.
import { h } from '../dom.js';
import { chartLayout } from '../stats.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const HEIGHT = 190;

function el(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

// values: numbers 0…max; labels: { first, last } under the x axis;
// label: the text for screen readers.
export function scoreChart(values, { max, firstLabel = '', lastLabel = '', label = '' }) {
  const box = h('div', { class: 'chart', role: 'img', 'aria-label': label });
  let drawnWidth = 0;

  function draw(width) {
    const w = Math.round(width);
    if (!w || w === drawnWidth) return;
    drawnWidth = w;
    const g = chartLayout(values, { width: w, height: HEIGHT, max });
    const root = el('svg', { viewBox: `0 0 ${w} ${HEIGHT}`, width: w, height: HEIGHT, 'aria-hidden': 'true', focusable: 'false' });
    g.ticks.forEach((tk) => {
      root.append(el('line', { class: 'chart-grid', x1: g.left, x2: g.right, y1: tk.y, y2: tk.y }));
      root.append(el('text', { class: 'chart-label', x: g.left - 8, y: tk.y + 4, 'text-anchor': 'end' }, String(tk.value)));
    });
    if (g.area) root.append(el('path', { class: 'chart-area', d: g.area }));
    if (values.length > 1) root.append(el('path', { class: 'chart-line', d: g.line }));
    const last = values.length - 1;
    values.forEach((v, i) => {
      root.append(el('circle', { class: i === last ? 'chart-dot last' : 'chart-dot', cx: g.x[i], cy: g.y[i], r: i === last ? 5 : 3.5 }));
    });
    // The value of the last attempt above its dot (kept inside the box).
    const lx = Math.min(g.right - 4, Math.max(g.left + 4, g.x[last]));
    root.append(el('text', {
      class: 'chart-value', x: lx, y: Math.max(12, g.y[last] - 10),
      'text-anchor': g.x[last] > g.right - 16 ? 'end' : 'middle',
    }, String(values[last])));
    root.append(el('text', { class: 'chart-label', x: g.left, y: HEIGHT - 8, 'text-anchor': 'start' }, firstLabel));
    if (values.length > 1) root.append(el('text', { class: 'chart-label', x: g.right, y: HEIGHT - 8, 'text-anchor': 'end' }, lastLabel));
    box.replaceChildren(root);
  }

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver((entries) => {
      if (!box.isConnected) { ro.disconnect(); return; }
      draw(entries[0].contentRect.width);
    });
    ro.observe(box);
  }
  // First paint at a phone width; the observer corrects it once attached.
  draw(320);
  return box;
}
