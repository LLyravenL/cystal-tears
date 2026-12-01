import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import postcss from 'postcss';

const css = postcss.parse(readFileSync(new URL('../src/v6.css', import.meta.url), 'utf8'));
const desktop = css.nodes.find(node => node.type === 'atrule' && node.name === 'media' && node.params === '(min-width: 761px)');
assert(desktop, 'desktop layout has its own breakpoint');
const ruleFor = selector => desktop.nodes.find(node => node.type === 'rule' && node.selectors.includes(selector));
const declaration = (rule, property) => rule?.nodes.find(node => node.type === 'decl' && node.prop === property)?.value;

for (const view of ['stats', 'list', 'search', 'news', 'schedule', 'together', 'discover']) {
  const header = ruleFor(`.view-${view} > .topbar`);
  assert.equal(declaration(header, 'position'), 'absolute', `${view} uses the vacant header row`);
  assert.equal(declaration(header, 'right'), '0', `${view} keeps the profile shortcut on the right`);
}
for (const selector of ['.view-stats .page-title', ...['list', 'search', 'news', 'schedule', 'together'].map(view => `.view-${view} > .page-title`)]) {
  const heading = ruleFor(selector);
  assert.equal(declaration(heading, 'padding-top'), '0', `${selector} moves up`);
  assert.equal(declaration(heading, 'padding-right'), '190px', `${selector} reserves room for the profile shortcut`);
}
assert.equal(declaration(ruleFor('.view-discover .discover-filters'), 'margin-top'), '0');
assert.equal(declaration(ruleFor('.view-discover .discover-filters > h2'), 'padding-right'), '190px');
assert.equal(declaration(ruleFor('.view-stats .stats-page > .stats-state:first-child'), 'margin-top'), '64px', 'heading-free states leave room for the shortcut');
assert(!ruleFor('.view-watch > .topbar'), 'player header retains its dedicated layout');
assert(!ruleFor('.view-home > .topbar'), 'home keeps its own spotlight layout');
console.log('Section headers: compact desktop headings, profile clearance, empty state and special views passed');
