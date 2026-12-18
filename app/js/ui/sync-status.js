// Library sync status line: progress during sync, last-synced time otherwise.
import { h } from './dom.js';
import { ago } from './format.js';
import * as library from '../library.js';
import * as bus from '../bus.js';
import { errorToast } from './toast.js';

const PHASE = { albums: 'albums', songs: 'liked songs', artists: 'followed artists', playlists: 'playlists' };

export function syncStatus({ withButton = false } = {}) {
  const text = h('span.sync-text');
  const bar = h('progress.sync-progress', { max: 1, value: 0, hidden: true });
  const btn = withButton && h('button.btn.btn-sync', { type: 'button', on: { click: () => library.sync().catch(errorToast) } }, 'Refresh library');
  const el = h('div.sync-status', { role: 'status', 'aria-live': 'polite' }, text, bar, btn);
  const paint = () => {
    const p = library.progress();
    const busy = library.syncing();
    el.classList.toggle('is-syncing', busy);
    if (btn) btn.disabled = busy;
    if (busy && p) {
      text.textContent = `Syncing ${PHASE[p.phase] || p.phase}… ${p.done.toLocaleString()} of ${(p.total || 0).toLocaleString()}`;
      bar.hidden = false;
      bar.max = p.total || 1;
      bar.value = p.done;
    } else {
      bar.hidden = true;
      text.textContent = busy ? 'Syncing your library…' : `Library synced ${ago(library.meta()?.lastSync)}`;
    }
  };
  const offs = ['library:progress', 'library:sync-start', 'library:sync-end', 'library:changed'].map((t) => bus.on(t, paint));
  paint();
  el.destroy = () => offs.forEach((o) => o());
  return el;
}
