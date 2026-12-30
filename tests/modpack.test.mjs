import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountPack } from '../web/js/modpack.js';
import { buildZip } from '../web/js/zip.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO2kAAAAASUVORK5CYII=';
function file(path, bytes) {
  const f = new File([bytes], path.split('/').pop());
  Object.defineProperty(f, 'webkitRelativePath', { value: path });
  f.arrayBuffer = () => { throw Error('Whole-file reads are not permitted'); };
  return f;
}
const archive = async (path, files) => file(path, await buildZip(Object.entries(files).map(([path, data]) => ({path, data}))));

test('JAR models, texture indirection, bilingual names and recipe output search', async () => {
  const jar = await archive('instance/mods/example.jar', {
    'assets/demo/lang/en_us.json': '{"item.demo.coin":"Gold Coin"}',
    'assets/demo/lang/zh_cn.json': '{"item.demo.coin":"金币"}',
    'assets/demo/models/item/coin.json': '{"parent":"demo:item/base","textures":{"gold":"demo:icons/gold"}}',
    'assets/demo/models/item/base.json': '{"textures":{"layer0":"#gold"}}',
    'assets/demo/textures/icons/gold.png': Buffer.from(png, 'base64'),
    'data/demo/recipes/craft.json': '{"result":{"item":"demo:coin","count":2}}',
    'data/demo/recipe/alt.json': '{"result":{"id":"demo:coin"}}',
    'data/demo/recipes/crush.json': '{"results":[{"item":"demo:coin"}]}',
  });
  const progress = [];
  const idx = await mountPack([jar], msg => progress.push(msg));
  assert.equal(idx.stats.archives, 1);
  assert.equal(idx.stats.errors, 0);
  assert.equal(idx.stats.recipes, 3);
  assert.equal(idx.itemName('demo:coin'), '金币');
  assert.equal(idx.search('item', 'GOLD')[0].id, 'demo:coin');
  assert.equal(idx.search('recipe', '金币', 2).length, 2);
  assert.equal(idx.search('recipe', 'craft')[0].output, 'demo:coin');
  assert.equal((await idx.recipe('demo:craft')).result.count, 2);
  assert.equal(await idx.icon('demo:coin'), `data:image/png;base64,${png}`);
  assert.ok(progress.length && progress.every(m => typeof m === 'string'));
});

test('loose resources and ZIP overlays take precedence over mods, indices are isolated', async () => {
  const jar = await archive('mods/a.jar', {'assets/a/lang/en_us.json':'{"item.a.stick":"Stick"}'});
  const pack = await archive('resourcepacks/a.zip', {'assets/a/lang/en_us.json':'{"item.a.stick":"Twig"}'});
  const loose = file('datapacks/a/data/a/recipe/stick.json', '{"result":"a:stick"}');
  const idx = await mountPack([pack, loose, jar]);
  assert.deepEqual(idx.search('recipe','twig'), [{id:'a:stick',name:'Twig',output:'a:stick'}]);
  assert.equal((await mountPack([jar])).itemName('a:stick'), 'Stick');
  assert.equal(await idx.icon('a:missing'), '');
  assert.equal(await idx.recipe('a:missing'), null);
});

test('bad archives and invalid JSON are isolated; texture data is read lazily', async () => {
  const idx = await mountPack([file('mods/bad.jar','bad'),file('data/demo/recipes/bad.json','{'),
    file('assets/demo/textures/item/bad.png','not PNG'),file('../assets/demo/textures/item/skip.png','bad')]);
  assert.deepEqual(idx.stats,{items:1,recipes:0,archives:0,errors:2});
  assert.equal(await idx.icon('demo:bad'), '');
  assert.equal(idx.stats.errors,3);
  assert.equal(idx.search('item','',0).length,0);
});

test('exact ID outranks substring hits and irrelevant folders are skipped', async () => {
  const ids = [...Array.from({length: 55}, (_, i) => `coin_${i}`), 'coin'];
  const idx = await mountPack([
    ...ids.map(id => file(`data/a/recipes/${id}.json`, JSON.stringify({result: `a:${id}`}))),
    file('pack/libraries/bad.jar', 'bad'), file('backups/old.zip', 'bad'),
    file('pack/backups/data/a/recipes/another.json', '{}'),
  ]);
  assert.deepEqual(idx.stats, {items:56, recipes:56, archives:0, errors:0});
  for (const kind of ['item','recipe']) {
    const hits = idx.search(kind, 'a:coin');
    assert.equal(hits[0].id, 'a:coin');
    assert.equal(hits.length, 50);
    assert.equal(idx.search(kind, 'a:coin', 100).length, 56);
  }
});
