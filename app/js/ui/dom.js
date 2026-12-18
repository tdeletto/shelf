// h('div.class#id', { attrs, on: {click}, dataset }, ...children). Text is always set as text (no innerHTML).
export function h(sel, attrs, ...children) {
  const [, tag = 'div', rest = ''] = sel.match(/^([a-z0-9-]*)(.*)$/i);
  const el = document.createElement(tag || 'div');
  for (const part of rest.match(/[.#][^.#]+/g) || []) {
    if (part[0] === '.') el.classList.add(part.slice(1)); else el.id = part.slice(1);
  }
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { children.unshift(attrs); attrs = null; }
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'on') for (const [ev, fn] of Object.entries(v)) el.addEventListener(ev, fn);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'text') el.textContent = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}
function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}
export const clear = (el) => { el.replaceChildren(); return el; };
/** Safe append / replace: skips null/false, flattens arrays. */
export const add = (el, ...children) => { append(el, children); return el; };
export const fill = (el, ...children) => { el.replaceChildren(); append(el, children); return el; };

const SVG = 'http://www.w3.org/2000/svg';
/** Sprite icon: <svg class="i"><use href="icons.svg#id"/></svg> (decorative). */
export function icon(id, cls = '') {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', `i${cls ? ` ${cls}` : ''}`);
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('focusable', 'false');
  const u = document.createElementNS(SVG, 'use');
  u.setAttribute('href', `icons.svg#${id}`);
  s.append(u);
  return s;
}
/** The "playing" bars as three rects so they can animate (static when paused). */
export function bars() {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('class', 'i bars');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.setAttribute('fill', 'currentColor');
  for (const [x, y, hh] of [[4.5, 10, 9], [10.25, 5, 14], [16, 8, 11]]) {
    const r = document.createElementNS(SVG, 'rect');
    for (const [k, v] of Object.entries({ x, y, width: 3.5, height: hh, rx: 1 })) r.setAttribute(k, v);
    s.append(r);
  }
  return s;
}
/** Swap one icon for another in place (e.g. play ↔ pause). */
export function setIcon(svg, id) { svg?.querySelector('use')?.setAttribute('href', `icons.svg#${id}`); }
