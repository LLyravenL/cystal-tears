import assert from 'node:assert/strict';
import { pickTitleTmdbBackdrop } from '../src/tmdb-match.js';

// The 1993 OVA and 2005 TV adaptation share the Japanese original title on TMDB.
const native = 'ああっ女神さまっ';
const ova = { id: 29117, name: 'Oh! My Goddess', original_name: native, original_language: 'ja', first_air_date: '1993-02-21', genre_ids: [16], backdrop_path: '/goddess-ova.jpg' };
const tv = { id: 912, name: 'Ah! My Goddess', original_name: native, original_language: 'ja', first_air_date: '2005-01-06', genre_ids: [16], backdrop_path: '/goddess-tv.jpg' };
const goddess = { tv: [tv, ova, tv], movie: [] };
assert.equal(pickTitleTmdbBackdrop(goddess, { names: ['Ah! My Goddess', native], format: 'OVA', year: 1993 }), '/goddess-ova.jpg');
assert.equal(pickTitleTmdbBackdrop(goddess, { names: ['Ah! My Goddess', native], format: 'TV', year: 2005 }), '/goddess-tv.jpg');
assert.equal(pickTitleTmdbBackdrop(goddess, { names: ['Ah! My Goddess', native], format: 'OVA' }), null, 'do not guess when editions are ambiguous');
assert.equal(pickTitleTmdbBackdrop(goddess, { names: [native], format: 'MOVIE', year: 1993 }), null, 'never use a TV entry for a movie');

const movie = { id: 9323, title: 'Ghost in the Shell', original_title: 'GHOST IN THE SHELL/攻殻機動隊', original_language: 'ja', release_date: '1995-11-18', genre_ids: [16], backdrop_path: '/ghost-film.jpg' };
const similarShow = { id: 8000, name: 'Ghost in the Shell', original_language: 'ja', first_air_date: '2026-04-01', genre_ids: [16], backdrop_path: '/ghost-series.jpg' };
const liveAction = { id: 315837, title: 'Ghost in the Shell', original_language: 'en', release_date: '2017-03-29', genre_ids: [28], backdrop_path: '/live-action.jpg' };
const ghost = { tv: [similarShow], movie: [liveAction, movie, movie] };
assert.equal(pickTitleTmdbBackdrop(ghost, { names: ['Ghost in the Shell'], format: 'MOVIE', year: 1995 }), '/ghost-film.jpg');
assert.equal(pickTitleTmdbBackdrop(ghost, { names: ['Ghost in the Shell'], format: 'TV', year: 2026 }), '/ghost-series.jpg');
assert.equal(pickTitleTmdbBackdrop(ghost, { names: ['Ghost in the Shell'] }), null, 'a shared name without identity must not select the first result');
assert.equal(pickTitleTmdbBackdrop(ghost, { names: ['Ghost in the Shell'], format: 'MOVIE', year: 2008 }), null, 'do not use the wrong movie year');
assert.equal(pickTitleTmdbBackdrop({ tv: [], movie: [{ ...movie, release_date: '' }] }, { names: ['Ghost in the Shell'], format: 'MOVIE', year: 1995 }), '/ghost-film.jpg', 'a sole undated exact result can still be used');
assert.equal(pickTitleTmdbBackdrop({ tv: [], movie: [{ ...movie, backdrop_path: null }] }, { names: ['Ghost in the Shell'], format: 'MOVIE', year: 1995 }), null);
console.log('Title TMDB matching: format, year, original names, duplicates and ambiguous adaptations passed');
