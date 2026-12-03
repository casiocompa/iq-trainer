// Tiny DOM builder: h('a', { class: 'row', href: '#/exam' }, 'text', child).
// Text children become text nodes, so no string ever goes through innerHTML.

export function h(tag, attrs, ...children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [name, value] of Object.entries(attrs)) {
      if (value === false || value === null || value === undefined) continue;
      if (/^on/i.test(name)) {
        // Handlers only as functions; a string would become inline code.
        if (typeof value === 'function') el.addEventListener(name.slice(2).toLowerCase(), value);
      } else if (name === 'style') {
        // Through CSSOM, not the attribute: the CSP of index.html allows no
        // inline style attributes.
        el.style.cssText = String(value);
      } else if (name === 'dataset') {
        Object.assign(el.dataset, value);
      } else {
        el.setAttribute(name, value === true ? '' : String(value));
      }
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

// SVG from a list of [tag, attrs] pairs; icons use currentColor.
export function svg(viewBox, parts, attrs = {}) {
  const root = document.createElementNS(SVG_NS, 'svg');
  root.setAttribute('viewBox', viewBox);
  root.setAttribute('aria-hidden', 'true');
  root.setAttribute('focusable', 'false');
  for (const [k, v] of Object.entries(attrs)) root.setAttribute(k, v);
  for (const [tag, a] of parts) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(a)) node.setAttribute(k, v);
    root.append(node);
  }
  return root;
}
