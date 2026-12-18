// Touch gestures (DESIGN §4.3), phone and tablet only:
//  - swipe right from the left edge: back one level;
//  - swipe down on full-screen Now Playing (from the top of its content): close it.
// Both ignore sliders, the A–Z index, drag handles and horizontal scrollers. Under reduced
// motion the layer doesn't follow the finger; the gesture still works on release.
import * as router from '../router.js';

const EDGE = 24;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const blocked = (t) => !!t.closest?.('input, textarea, select, .range, .az, .handle, dialog, [data-no-swipe]');
function inHorizontalScroller(t) {
  for (let n = t; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1) {
      const ox = getComputedStyle(n).overflowX;
      if (ox === 'auto' || ox === 'scroll') return true;
    }
  }
  return false;
}

export function installGestures(layer) {
  // Edge swipe back
  let edge = null;
  addEventListener('touchstart', (e) => {
    edge = null;
    if (router.isDesktop() || e.touches.length !== 1 || location.hash.replace(/\?.*/, '') === '#/' || !location.hash) return;
    const p = e.touches[0];
    if (p.clientX > EDGE || blocked(e.target) || inHorizontalScroller(e.target)) return;
    edge = { x: p.clientX, y: p.clientY, t: performance.now() };
  }, { passive: true });
  addEventListener('touchend', (e) => {
    if (!edge) return;
    const p = e.changedTouches[0];
    const dx = p.clientX - edge.x; const dy = Math.abs(p.clientY - edge.y);
    const fast = dx / Math.max(1, performance.now() - edge.t) > 0.5;
    edge = null;
    if (dx > 0 && dx > dy * 2 && (dx > 80 || (dx > 30 && fast))) router.back();
  }, { passive: true });

  // Swipe down to close Now Playing
  let down = null;
  layer.addEventListener('touchstart', (e) => {
    down = null;
    if (!layer.classList.contains('open') || e.touches.length !== 1 || blocked(e.target)) return;
    const scroller = layer.querySelector('.np, .scroll');
    if (scroller && scroller.scrollTop > 0) return;
    const p = e.touches[0];
    down = { x: p.clientX, y: p.clientY, t: performance.now(), dy: 0, dir: null };
  }, { passive: true });
  layer.addEventListener('touchmove', (e) => {
    if (!down) return;
    const p = e.touches[0];
    const dx = p.clientX - down.x; const dy = p.clientY - down.y;
    if (!down.dir && Math.hypot(dx, dy) > 8) down.dir = Math.abs(dy) > Math.abs(dx) && dy > 0 ? 'down' : 'other';
    if (down.dir !== 'down') return;
    down.dy = Math.max(0, dy);
    if (!reduced()) { layer.style.transition = 'none'; layer.style.transform = `translateY(${down.dy}px)`; }
  }, { passive: true });
  const end = () => {
    if (!down) return;
    const { dy, t, dir } = down;
    down = null;
    layer.style.transition = ''; layer.style.transform = '';
    if (dir !== 'down') return;
    const v = dy / Math.max(1, performance.now() - t);
    if (dy > layer.clientHeight * 0.25 || (dy > 40 && v > 0.5)) router.back();
  };
  layer.addEventListener('touchend', end, { passive: true });
  layer.addEventListener('touchcancel', () => { if (down) { down = null; layer.style.transition = ''; layer.style.transform = ''; } }, { passive: true });
}
