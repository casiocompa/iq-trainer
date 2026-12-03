// Inline SVG icons (stroke = currentColor), 24×24 grid.
import { svg } from './dom.js';

const stroke = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2',
  'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
const line = (d) => ['path', { d, ...stroke }];

const ICONS = {
  home: [line('M3 10.5 12 3l9 7.5'), line('M5 9.5V20h5v-6h4v6h5V9.5')],
  training: [line('M4 19V9'), line('M10 19V5'), line('M16 19v-7'), line('M22 19H2')],
  exam: [['circle', { cx: '12', cy: '13', r: '8', ...stroke }], line('M12 9v4l2.5 2.5'), line('M9 2h6')],
  stats: [line('M3 20h18'), line('M5 16l4-5 4 3 6-8')],
  settings: [['circle', { cx: '12', cy: '12', r: '3', ...stroke }],
    line('M12 2v3M12 19v3M4.9 4.9 7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1')],
  chevron: [line('M9 6l6 6-6 6')],
  series: [line('M4 17l4-4 4 3 8-9')],
  arithmetic: [line('M5 12h14'), line('M12 5v14')],
  logic: [line('M6 4v6a6 6 0 0 0 12 0V4'), line('M12 16v4')],
  verbal: [line('M4 7h10'), line('M4 12h16'), line('M4 17h7')],
  matrices: [['rect', { x: '3', y: '3', width: '7', height: '7', rx: '1.5', ...stroke }],
    ['rect', { x: '14', y: '3', width: '7', height: '7', rx: '1.5', ...stroke }],
    ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1.5', ...stroke }],
    line('M17.5 15.5v4M15.5 17.5h4')],
  attention: [['circle', { cx: '12', cy: '12', r: '9', ...stroke }],
    ['circle', { cx: '12', cy: '12', r: '4', ...stroke }]],
  memory: [line('M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V7a3 3 0 0 0-3-3z'),
    line('M15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0')],
  kot: [line('M5 4h11l3 3v13H5z'), line('M9 11h6M9 15h6')],
  warmup: [line('M13 2 4 14h7l-1 8 9-12h-7z')],
};

export function icon(name, cls = 'icon') {
  return svg('0 0 24 24', ICONS[name] || [], { class: cls });
}
