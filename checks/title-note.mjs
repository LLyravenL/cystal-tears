import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import React, { act, useState } from 'react';
import { createServer } from 'vite';
import react from '@vitejs/plugin-react';

const page = readFileSync(new URL('../src/TitlePage.jsx', import.meta.url), 'utf8');
const position = page.indexOf('<TitleNote note={localEntry?.notes} />');
assert(page.indexOf('className="simple-title-chips"') < position && position < page.indexOf('className="simple-title-tabs"'), 'note is between metadata and the information tabs');
const css = readFileSync(new URL('../src/title-note.css', import.meta.url), 'utf8');
assert.match(css, /var\(--title-banner, none\)/, 'the current anime artwork subtly customises the note');
assert.match(css, /text-align:\s*center/);
assert.match(css, /white-space:\s*pre-wrap/);

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost/' });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
globalThis.Image = dom.window.Image;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let failWrite = false;
let writes = 0;
const response = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
globalThis.fetch = async (url, options = {}) => {
  if (String(url) === '/api/auth/me') return response({ user: { id: 1 }, csrf: 'token', configured: true });
  if (String(url) === '/api/mal-auth/me') return response({ user: null, configured: true });
  if (String(url) === '/api/list-entry/101') {
    if (options.method === 'POST') { writes++; return failWrite ? response({ error: 'failed' }, 500) : response({ entry: {} }); }
    return response({ entry: null, episodes: 12 });
  }
  return response({});
};
window.fetch = globalThis.fetch;
const { createRoot } = await import('react-dom/client');
const vite = await createServer({ configFile: false, plugins: [react()], optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
let root;
try {
  const { default: TitleNote } = await vite.ssrLoadModule('/src/TitleNote.jsx');
  const { default: ListEditor } = await vite.ssrLoadModule('/src/ListEditor.jsx');
  const anime = { id: 101, title: { english: 'Air' }, episodes: 12 };
  function Fixture() {
    const [entry, setEntry] = useState(null);
    return React.createElement(React.Fragment, null,
      React.createElement(TitleNote, { note: entry?.notes }),
      React.createElement(ListEditor, { anime, aniListId: 101, malId: 101, localEntry: entry, onSaveLocal: (_anime, form) => setEntry(form), onRemoveLocal: () => setEntry(null), onClose() {} }),
    );
  }
  root = createRoot(document.querySelector('#root'));
  await act(async () => { root.render(React.createElement(Fixture)); });
  assert.equal(document.querySelector('.title-personal-note'), null, 'empty notes leave no empty panel');
  const edit = async (value) => {
    const textarea = document.querySelector('[aria-label="List note"]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(textarea, value);
      textarea.dispatchEvent(new window.Event('input', { bubbles: true }));
      textarea.dispatchEvent(new window.Event('change', { bubbles: true }));
    });
  };
  await edit('Line one\n<script>not markup</script>');
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(document.querySelector('.title-personal-note p').textContent, '“Line one\n<script>not markup</script>”');
  assert.equal(document.querySelector('.title-personal-note script'), null, 'user text is never interpreted as HTML');
  await edit('Synced note');
  failWrite = true;
  await act(async () => document.querySelector('.title-sync-provider-button.anilist').click());
  assert.match(document.querySelector('.title-personal-note').textContent, /Line one/, 'failed sync does not publish an unsaved note');
  failWrite = false;
  await act(async () => document.querySelector('.title-sync-provider-button.anilist').click());
  assert.equal(writes, 2);
  assert.equal(document.querySelector('.title-personal-note p').textContent, '“Synced note”', 'successful sync also saves locally for the title page');
  await edit('   ');
  await act(async () => document.querySelector('.title-sync-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true })));
  assert.equal(document.querySelector('.title-personal-note'), null, 'clearing the saved note removes the quote');
  console.log('Title note: local save, successful and failed sync, safe text, clearing and placement passed');
} finally {
  if (root) await act(async () => root.unmount());
  await vite.close();
  dom.window.close();
}
