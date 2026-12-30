import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mountPack } from '../web/js/modpack.js';
import { buildZip } from '../web/js/zip.js';
import { createCatalogResources } from '../web/js/catalog-resources.js';

const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aO2kAAAAASUVORK5CYII=';
function file(path, bytes) {
  const f = new File([bytes], path.split('/').pop());
  Object.defineProperty(f, 'webkitRelativePath', { value: path });
  f.arrayBuffer = () => { throw Error('Whole-file reads are not permitted'); };
  return f;
}
const archive = async (path, files) => file(path, await buildZip(Object.entries(files).map(([path, data]) => ({path, data}))));

const vanilla = () => archive('versions/client.jar', {
  'assets/minecraft/lang/en_us.json':'{"item.minecraft.diamond":"Diamond"}',
  'assets/minecraft/models/item/diamond.json':'{"parent":"minecraft:item/generated","textures":{"layer0":"minecraft:item/diamond"}}',
  'assets/minecraft/textures/item/diamond.png':Buffer.from(png, 'base64'),
  'data/minecraft/recipes/diamond.json':'{"result":{"item":"minecraft:diamond"}}',
});

test('explicit client core populates vanilla IDs, names, icons and recipes without a folder', async () => {
  const idx = await mountPack([], () => {}, {coreFiles:[await vanilla()]});
  assert.equal(idx.search('item','diamond')[0].id, 'minecraft:diamond');
  assert.equal(idx.search('recipe','Diamond')[0].id, 'minecraft:diamond');
  assert.equal(await idx.icon('minecraft:diamond'), `data:image/png;base64,${png}`);
  assert.deepEqual(idx.coreSources,[{name:'client.jar', assets:true, recipes:true}]);
});

test('core is below modpack overlays; either group may be replaced or removed independently', async () => {
  const session = createCatalogResources();
  const mod = await archive('mods/example.jar', {'assets/demo/models/item/coin.json':'{}'});
  const overlay = file('resourcepacks/zh/assets/minecraft/lang/zh_cn.json','{"item.minecraft.diamond":"钻石"}');
  await session.replace('folder',[mod,overlay]);
  await session.replace('core',[await vanilla()]);
  assert.equal(session.index.search('item','钻石')[0].id,'minecraft:diamond');
  assert.ok(session.index.search('item','demo:coin').length);
  const original = session.index;
  await assert.rejects(session.replace('core',[mod]),/核心 JAR 导入失败/);
  assert.equal(session.index,original);
  await session.replace('folder',[mod]);
  assert.equal(session.index.itemName('minecraft:diamond'),'Diamond');
  await session.replace('core',[]);
  assert.equal(session.index.search('item','minecraft:diamond').length,0);
  assert.ok(session.index.search('item','demo:coin').length);
  await session.replace('folder',[]);
  assert.equal(session.index,null);
});

test('mod recipes override core recipes regardless of selection order', async () => {
  const mod = file('datapacks/x/data/minecraft/recipe/diamond.json','{"result":"minecraft:emerald"}');
  const idx = await mountPack([mod], () => {}, {coreFiles:[await vanilla()]});
  assert.equal((await idx.recipe('minecraft:diamond')).result,'minecraft:emerald');
});

test('modern bundled dedicated server imports nested recipes without scanning libraries', async () => {
  const nested = await buildZip([{path:'data/minecraft/recipe/stick.json',data:'{"result":"minecraft:stick"}'}]);
  const server = await archive('server.jar', {
    'META-INF/versions/1.21/server-1.21.jar':nested,
    'META-INF/libraries/dependency.jar':'not an archive',
  });
  const idx = await mountPack([], () => {}, {coreFiles:[server]});
  assert.equal(idx.stats.errors,0);
  assert.equal(idx.search('recipe','stick')[0].id,'minecraft:stick');
  assert.deepEqual(idx.coreSources,[{name:'server.jar',assets:false,recipes:true}]);
});

test('broken overlay falls back; modern item definitions and commented JSON resolve', async () => {
  const jar = await archive('mods/demo.jar', {
    'assets/demo/items/gem.json': '{"model":{"model":"demo:item/variant"}}',
    'assets/demo/models/item/variant.json': '{/* note */"textures":{"layer0":"demo:icons/item",},}',
    'assets/demo/textures/icons/item.png': Buffer.from(png, 'base64'),
    'assets/demo/lang/en_us.json': '{"item.demo.gem":"https://example.com/", // comment\n}',
    'data/demo/recipes/gem.json': '{"result":"demo:gem"}',
  });
  const idx = await mountPack([jar, file('resourcepacks/x/assets/demo/textures/icons/item.png','bad'),
    file('datapacks/x/data/demo/recipe/gem.json','bad')]);
  assert.equal(idx.itemName('demo:gem'), 'https://example.com/');
  assert.equal(await idx.icon('demo:gem'), `data:image/png;base64,${png}`);
  assert.equal((await idx.recipe('demo:gem')).result, 'demo:gem');
  assert.equal(idx.stats.errors, 2);
  assert.match(idx.issues.join(' '), /item\.png/);
});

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

test('ZIP64 central directory records are accepted without whole-file reads', async () => {
  const raw = Buffer.from(await buildZip([{path:'data/a/recipes/coin.json', data:'{"result":"a:coin"}'}]));
  const end = raw.length - 22;
  const size = raw.readUInt32LE(end + 12), start = raw.readUInt32LE(end + 16);
  const record = Buffer.alloc(56), locator = Buffer.alloc(20), eocd = Buffer.from(raw.subarray(end));
  record.writeUInt32LE(0x06064b50);
  record.writeBigUInt64LE(44n, 4);
  record.writeBigUInt64LE(1n, 24);
  record.writeBigUInt64LE(1n, 32);
  record.writeBigUInt64LE(BigInt(size), 40);
  record.writeBigUInt64LE(BigInt(start), 48);
  locator.writeUInt32LE(0x07064b50);
  locator.writeBigUInt64LE(BigInt(end), 8);
  locator.writeUInt32LE(1, 16);
  eocd.writeUInt16LE(65535, 8);
  eocd.writeUInt16LE(65535, 10);
  eocd.writeUInt32LE(0xffffffff, 12);
  eocd.writeUInt32LE(0xffffffff, 16);
  const index = await mountPack([file('mods/zip64.jar', Buffer.concat([raw.subarray(0,end),record,locator,eocd]))]);
  assert.equal(index.stats.errors,0);
  assert.equal(index.search('recipe','')[0].id,'a:coin');
});
