import test from 'node:test';
import assert from 'node:assert/strict';
import { mcLayout, mcWidth, previewPageCount } from '../web/js/ui/preview.js';
import { atlas, glyphs } from '../web/js/preview-assets.js';

const row = text => Array.from(text, c => ({ c, w: mcWidth(c) }));
test('reference line wraps after twelve full-width glyphs', () => {
  const { lines } = mcLayout([row('我梦见这凶暴魔物最终遮天蔽日')], -4, 'RESIZE');
  assert.deepEqual(lines.map(line => line.length), [12, 2]);
});
test('resize and truncate work independently', () => {
  const rows = [row('字'.repeat(224))];
  assert.equal(mcLayout(rows, -4, 'RESIZE').scale, 116 / 118);
  assert.equal(mcLayout(rows, 22, 'TRUNCATE').lines.length, 14);
});
test('category index starts a second spread after 11 entries', () => {
  const entries = Array.from({length: 12}, () => ({category: 'cat'}));
  assert.equal(previewPageCount({entries}, {ui: {selection: {kind:'category',id:'cat'}}}), 2);
});
test('embedded pack has seven themes and complete BMP bitmap table', () => {
  assert.equal(Object.keys(atlas).filter(k => k.startsWith('gui/book_')).length, 7);
  assert.equal(Buffer.from(glyphs,'base64').length, 65536 * 32);
});
