import { playlistRow } from '../ui/rows.js';
import { libraryList } from './common.js';
import * as library from '../library.js';

export default function playlists(el) {
  return libraryList(el, {
    title: 'Playlists',
    items: () => library.playlists(),
    renderRow: (p) => playlistRow(p),
    emptyText: 'No playlists yet.',
    className: 'vlist-playlists',
  }).cleanup;
}
