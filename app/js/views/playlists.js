import { libraryScreen } from './common.js';
import { playlistDesc } from '../ui/rows.js';
import * as library from '../library.js';

export default function playlists(ctx) {
  return libraryScreen(ctx, {
    title: 'Playlists',
    items: () => library.playlists(),
    desc: (p) => playlistDesc(p),
    className: 'art-list',
    empty: { icon: 'playlist', title: 'No playlists yet', body: 'Playlists you make or follow on Spotify show up here.' },
  }).cleanup;
}
