import { sharedVn } from './vn-share.js';
// Per-history-entry state survives refresh without sending a fresh tab to an old page.
const VIEWS = new Set(['home','discover','search','list','news','schedule','stats','profile','creator','together','title','watch','music','visual-novels','settings']);
const text = (value, fallback) => typeof value === 'string' ? value : fallback;
export function readNavigation(state, search = '') {
  const saved = state?.ctNav || {};
  const params = new URLSearchParams(search);
  const selected = saved.selected && typeof saved.selected === 'object' && saved.selected.id ? saved.selected : null;
  let view = VIEWS.has(saved.view) ? saved.view : 'home';
  if ((view === 'title' || view === 'watch') && !selected) view = 'home';
  // Explicit room/auth/share links take precedence over the entry being restored.
  if (params.has('room')) view = 'together';
  else if (params.has('auth')) view = 'profile';
  else if (params.has('anime')) view = 'home';
  else if (sharedVn(params.get('vn'))) view = 'visual-novels';
  return { view, selected, section: text(saved.section, 'Popular'),
    discoverSearch: typeof saved.discoverSearch === 'boolean' ? saved.discoverSearch : true,
    genre: text(saved.genre, 'All'), returnView: VIEWS.has(saved.returnView) ? saved.returnView : 'home',
    episode: Number.isInteger(saved.episode) && saved.episode > 0 ? saved.episode : 1,
    variant: saved.variant === 'dub' ? 'dub' : 'sub', provider: text(saved.provider, 'mclaren'),
    search: text(saved.search, ''), query: text(saved.query, '') };
}
export function readVnNavigation(state, search = '') {
  const shared = sharedVn(new URLSearchParams(search).get('vn'));
  if (shared) return { screen: 'title', novel: shared, shared: true, lens: 'home', query: '', searchOpen: false, page: 0, hot: 0 };
  const saved = state?.vnState || {};
  const novel = saved.novel && typeof saved.novel === 'object' && saved.novel.id && saved.novel.title ? saved.novel : null;
  return { screen: state?.vn === 'title' && novel ? 'title' : 'sheet', novel,
    lens: ['home','foryou','popular','beloved'].includes(state?.vnLens) ? state.vnLens : 'home',
    query: text(saved.query, ''), searchOpen: saved.searchOpen === true,
    page: Number.isInteger(saved.page) && saved.page >= 0 ? saved.page : 0,
    hot: Number.isInteger(saved.hot) && saved.hot >= 0 && saved.hot < 6 ? saved.hot : 0 };
}
