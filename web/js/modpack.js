// Local, read-only Minecraft resource index. Never execute mods or unpack to disk.
import { crc32 } from './zip.js';
import { bytesToBase64 } from './util.js';

const decoder = new TextDecoder();
const MiB = 1024 * 1024;
const u16 = (view, offset) => view.getUint16(offset, true);
const u32 = (view, offset) => view.getUint32(offset, true);
const resourceId = (value) => {
  if (typeof value !== 'string' || !/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(value)) return '';
  return value.includes(':') ? value : `minecraft:${value}`;
};
const normalize = (path) => String(path || '').replaceAll('\\', '/').replace(/^\.\//, '');
const safe = (path) => !path.startsWith('/') && !path.includes('\0') && !path.split('/').includes('..');

async function viewAt(file, start, size) {
  if (start < 0 || size < 0 || start + size > file.size) throw Error('ZIP 越界');
  return new DataView(await file.slice(start, start + size).arrayBuffer());
}

// Only read the central directory. File slices, not entire JAR buffers, survive mounting.
async function directory(file, includeServer = false) {
  const tail = await viewAt(file, Math.max(0, file.size - 65557), Math.min(file.size, 65557));
  let end = tail.byteLength - 22;
  for (; end >= 0; end--) {
    if (u32(tail, end) === 0x06054b50 && end + 22 + u16(tail, end + 20) === tail.byteLength) break;
  }
  if (end < 0 || u32(tail, end + 4)) throw Error('无效或分卷 ZIP');
  let count = u16(tail, end + 10), size = u32(tail, end + 12), start = u32(tail, end + 16);
  const eocd = file.size - tail.byteLength + end;
  if (count === 65535 || size === 0xffffffff || start === 0xffffffff) {
    const locator = await viewAt(file, eocd - 20, 20);
    if (u32(locator, 0) === 0x07064b50) {
      const record = await viewAt(file, Number(locator.getBigUint64(8, true)), 56);
      if (u32(record, 0) !== 0x06064b50 || u32(record, 16) || u32(record, 20)) throw Error('无效或分卷 ZIP64');
      [count, size, start] = [32, 40, 48].map(pos => Number(record.getBigUint64(pos, true)));
    }
  }
  if (count > 300000 || size > 64 * MiB || start + size > eocd) {
    throw Error('归档目录越界或过大');
  }
  const dir = await viewAt(file, start, size);
  const entries = [];
  for (let i = 0, pos = 0; i < count; i++) {
    if (u32(dir, pos) !== 0x02014b50) throw Error('目录已损坏');
    const len = u16(dir, pos + 28), next = pos + 46 + len + u16(dir, pos + 30) + u16(dir, pos + 32);
    if (next > size) throw Error('目录不完整');
    const path = normalize(decoder.decode(new Uint8Array(dir.buffer, pos + 46, len)));
    if (len <= 1024 && safe(path) && (/\.(json|png)$/i.test(path) ||
        includeServer && /^META-INF\/versions\/[^/]+\/[^/]+\.jar$/.test(path))) {
      const entry = { file, path, start, method: u16(dir, pos + 10), flags: u16(dir, pos + 8),
        crc: u32(dir, pos + 16), packed: u32(dir, pos + 20), size: u32(dir, pos + 24),
        offset: u32(dir, pos + 42) };
      const extraEnd = pos + 46 + len + u16(dir, pos + 30);
      for (let extra = pos + 46 + len; extra + 4 <= extraEnd;) {
        const tag = u16(dir, extra), length = u16(dir, extra + 2);
        if (extra + 4 + length > extraEnd) throw Error('ZIP 扩展字段损坏');
        if (tag === 1) {
          let cursor = extra + 4;
          for (const key of ['size', 'packed', 'offset']) {
            if (entry[key] !== 0xffffffff) continue;
            if (cursor + 8 > extra + 4 + length) throw Error('ZIP64 扩展字段不完整');
            entry[key] = Number(dir.getBigUint64(cursor, true));
            if (!Number.isSafeInteger(entry[key])) throw Error('ZIP64 数值越界');
            cursor += 8;
          }
        }
        extra += 4 + length;
      }
      entries.push(entry);
    }
    pos = next;
  }
  return entries;
}

async function read(ref, limit) {
  const { file, size, packed, offset, method } = ref;
  if (size > limit) throw Error('资源超过大小上限');
  if (offset === undefined) return new Uint8Array(await file.slice(0, size).arrayBuffer());
  if (ref.flags & 1 || ![0, 8].includes(method) || packed > limit + 65536) throw Error('不支持的 ZIP 条目');
  const header = await viewAt(file, offset, 30);
  const start = offset + 30 + u16(header, 26) + u16(header, 28);
  if (u32(header, 0) !== 0x04034b50 || u16(header, 8) !== method || start + packed > ref.start) {
    throw Error('ZIP 文件头错误');
  }
  const blob = file.slice(start, start + packed);
  let bytes;
  if (!method) bytes = new Uint8Array(await blob.arrayBuffer());
  else {
    const reader = blob.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    bytes = new Uint8Array(size);
    let written = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (written + value.length > size) {
        await reader.cancel();
        throw Error('解压超过声明长度');
      }
      bytes.set(value, written);
      written += value.length;
    }
    if (written !== size) throw Error('条目不完整');
  }
  if (bytes.length !== size || crc32(bytes) !== ref.crc) throw Error('资源校验失败');
  return bytes;
}

// Some mod loaders tolerate JSON comments and trailing commas. Never edit quoted strings.
function parseResource(text) {
  try { return JSON.parse(text); } catch {
    const strings = /"(?:[^"\\]|\\.)*"|\/\/[^\r\n]*|\/\*[\s\S]*?\*\//g;
    const clean = text.replace(strings, token => token.startsWith('/') ? ' ' : token);
    return JSON.parse(clean.replace(/"(?:[^"\\]|\\.)*"|,\s*(?=[}\]])/g, t => t.startsWith(',') ? '' : t));
  }
}

function resultId(recipe) {
  const result = recipe.result ?? recipe.results ?? recipe.output;
  const value = Array.isArray(result) ? result[0] : result;
  return resourceId(typeof value === 'string' ? value : value?.id ?? value?.item);
}

/** Mount selected folders, individual ZIP/JAR files or loose assets. Last overlay wins. */
export async function mountPack(files, onProgress = () => {}, { coreFiles = [] } = {}) {
  const stats = { items: 0, recipes: 0, archives: 0, errors: 0 };
  const names = { zh_cn: new Map(), en_us: new Map() };
  const items = new Set(), textures = new Map(), models = new Map(), recipes = new Map();
  const languages = [], outputs = new Map(), failed = new WeakSet();
  const issues = [], definitions = new Map();
  function fail(ref, error) {
    if (failed.has(ref)) return;
    failed.add(ref);
    stats.errors++;
    if (issues.length < 200) issues.push(`${ref.file ? ref.file.name + ' → ' + ref.path : ref.webkitRelativePath || ref.name}：${error.message}`);
  }
  async function json(ref, limit = MiB) {
    for (; ref; ref = ref.previous) {
      if (failed.has(ref)) continue;
      try {
        const obj = parseResource(decoder.decode(await read(ref, limit)));
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('无效 JSON');
        return obj;
      } catch (error) { fail(ref, error); }
    }
    return null;
  }
  function overlay(map, key, ref) {
    ref.previous = map.get(key);
    map.set(key, ref);
  }
  function register(ref) {
    const m = ref.path.match(/(?:^|\/)(assets|data)\/([a-z0-9_.-]+)\/([a-z0-9_./-]+)$/);
    if (!m) return;
    const [, root, ns, path] = m;
    if (root === 'data') {
      const recipe = path.match(/^recipes?\/(.+)\.json$/);
      if (recipe) overlay(recipes, `${ns}:${recipe[1]}`, ref);
      return;
    }
    const lang = path.match(/^lang\/(zh_cn|en_us)\.json$/);
    if (lang) languages.push([lang[1], ref]);
    const definition = path.match(/^items\/(.+)\.json$/);
    if (definition) {
      const id = `${ns}:${definition[1]}`;
      overlay(definitions, id, ref);
      items.add(id);
    }
    const model = path.match(/^models\/(.+)\.json$/), png = path.match(/^textures\/(.+)\.png$/);
    const key = model?.[1] ?? png?.[1];
    if (!key) return;
    overlay(model ? models : textures, `${ns}:${key}`, ref);
    if (key.startsWith('item/')) items.add(`${ns}:${key.slice(5)}`);
  }
  const coreSources = [];
  async function coreEntries(file) {
    const entries = await directory(file, true);
    const resources = entries.filter(ref => /^(assets|data)\/minecraft\//.test(ref.path));
    // Modern dedicated server downloads wrap the actual server JAR. Extract
    // only that archive, with a cap; never execute a class or traverse libraries.
    for (const inner of entries.filter(ref => /^META-INF\/versions\/[^/]+\/[^/]+\.jar$/.test(ref.path))) {
      onProgress(`正在读取内层服务端核心 ${file.name} → ${inner.path}`);
      const bytes = await read(inner, 256 * MiB);
      const nested = new File([bytes], `${file.name} → ${inner.path}`);
      resources.push(...(await directory(nested)).filter(ref => /^(assets|data)\/minecraft\//.test(ref.path)));
    }
    if (!resources.length) throw Error(`${file.name} 不含原版 assets/minecraft 或 data/minecraft，请选择对应版本客户端或服务端核心 JAR`);
    coreSources.push({ name:file.name, assets:resources.some(ref => ref.path.startsWith('assets/')),
      recipes:resources.some(ref => /^data\/minecraft\/recipes?\//.test(ref.path)) });
    return resources;
  }
  const coreInputs = Array.from(coreFiles, file => ({file, path:file.name, archive:true, priority:0.5, core:true}));
  const inputs = Array.from(files, file => {
    const path = normalize(file.webkitRelativePath || file.relativePath || file.path || file.name);
    const archive = /\.(jar|zip)$/i.test(path);
    const priority = /(?:^|\/)(resourcepacks|datapacks)\//i.test(path) ? 3 :
      /\.jar$/i.test(path) ? (/(?:^|\/)versions\//i.test(path) ? 0 : 1) : 2;
    return { file, path, archive, priority };
  }).filter(({path, archive}) => {
    if (!safe(path)) return false;
    // Only inspect ancestor folders, not namespaces or texture names under assets/data.
    const parents = path.split(/(?:^|\/)(?:assets|data)\//, 1)[0];
    if (/(?:^|\/)(?:libraries|backups?|logs|crash-reports|screenshots|shaderpacks|\.git|node_modules)(?:\/|$)/i.test(parents)) return false;
    return archive || /(?:^|\/)(assets|data)\//.test(path);
  }).concat(coreInputs).sort((a,b) => a.priority - b.priority);
  for (let i = 0; i < inputs.length; i++) {
    const { file, path, archive, core } = inputs[i];
    if (archive) {
      onProgress(`正在索引 ${i+1}/${inputs.length} · ${file.name}`);
      try {
        const entries = core ? await coreEntries(file) : await directory(file);
        for (const entry of entries) register(entry);
        stats.archives++;
      } catch (error) {
        if (core) throw Error(`核心 JAR 导入失败：${error.message}`);
        fail(file, error);
      }
    } else register({ file, path, size: file.size });
  }
  onProgress(`正在读取 ${languages.length} 份语言文件`);
  for (const [lang, ref] of languages) {
    const dict = await json(ref, 8 * MiB);
    for (const [key, value] of Object.entries(dict || {})) {
      const match = key.match(/^(item|block)\.([a-z0-9_-]+)\.([a-z0-9_./-]+)$/);
      if (!match || typeof value !== 'string') continue;
      const id = `${match[2]}:${match[3]}`;
      names[lang].set(id, value.replace(/§./g, ''));
      if (match[1] === 'item' || textures.has(`${match[2]}:block/${match[3]}`)) items.add(id);
    }
  }
  const ids = Array.from(recipes.keys());
  for (let i = 0; i < ids.length; i += 8) {
    if (i % 256 === 0) onProgress(`正在解析配方 ${i}/${ids.length}`);
    await Promise.all(ids.slice(i, i + 8).map(async id => {
      const recipe = await json(recipes.get(id));
      if (!recipe) { recipes.delete(id); return; }
      const output = resultId(recipe);
      outputs.set(id, output);
      if (output) items.add(output);
    }));
  }
  stats.items = items.size;
  stats.recipes = recipes.size;
  const itemName = id => names.zh_cn.get(resourceId(id)) || names.en_us.get(resourceId(id)) || id;
  function search(kind, query, limit = 50) {
    const rows = [], q = String(query ?? '').toLowerCase().trim();
    if (!(limit > 0) || !['item', 'recipe'].includes(kind)) return rows;
    const source = kind === 'item' ? items : recipes;
    if (source.has(q)) {
      const output = kind === 'item' ? q : outputs.get(q);
      rows.push({ id: q, name: itemName(output || q), output });
      if (rows.length >= limit) return rows;
    }
    for (const id of source.keys()) {
      if (id === q) continue;
      const output = kind === 'item' ? id : outputs.get(id);
      const name = itemName(output || id);
      if (!q || id.includes(q) || output.includes(q) || name.toLowerCase().includes(q) ||
          names.en_us.get(output)?.toLowerCase().includes(q)) {
        rows.push({id, name, output});
        if (rows.length >= limit) break;
      }
    }
    return rows;
  }
  async function resolveIcon(id) {
    const [ns, path] = id.split(':');
    const vars = new Map();
    let key = `${ns}:item/${path}`;
    const def = await json(definitions.get(id));
    const choice = def?.model;
    const modelId = resourceId(choice?.model || choice?.fallback?.model || choice?.models?.[0]?.model || choice?.on_false?.model);
    if (models.has(modelId)) key = modelId;
    for (let depth = 0; depth < 12 && models.has(key); depth++) {
      const model = await json(models.get(key));
      if (!model) break;
      for (const [slot, value] of Object.entries(model.textures || {})) {
        const texture = typeof value === 'string' ? value : value?.texture;
        if (!vars.has(slot) && typeof texture === 'string') vars.set(slot, texture);
      }
      key = resourceId(model.parent);
    }
    const candidates = ['layer0', 'all', 'side', 'front', 'particle', ...vars.keys()];
    const sources = new Set();
    for (const slot of candidates) {
      let value = vars.get(slot);
      for (let depth = 0; depth < 12 && value?.startsWith('#'); depth++) value = vars.get(value.slice(1));
      if (!value) continue;
      const clean = value.replace(/^(.*:)?textures\//, '$1').replace(/\.png$/, '');
      sources.add(textures.get(resourceId(clean)));
      if (!clean.includes(':')) sources.add(textures.get(`${ns}:${clean}`));
    }
    for (const folder of ['item','block','items','blocks']) sources.add(textures.get(`${ns}:${folder}/${path}`));
    for (const source of sources) {
      for (let ref = source; ref; ref = ref.previous) {
        if (failed.has(ref)) continue;
        try {
          const bytes = await read(ref, 8 * MiB);
          const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
          if (bytes.length < 45 || view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
              view.getUint32(12) !== 0x49484452 || view.getUint32(16) * view.getUint32(20) > 16777216) {
            throw Error('无效或过大的 PNG');
          }
          const url = `data:image/png;base64,${bytesToBase64(bytes)}`;
          if (typeof Image !== 'undefined') {
            const image = new Image();
            image.src = url;
            await image.decode();
          }
          return url;
        } catch (error) { fail(ref, error); }
      }
    }
    return '';
  }
  const cache = new Map();
  async function icon(value) {
    const id = resourceId(value);
    if (!id) return '';
    if (!cache.has(id)) {
      if (cache.size >= 64) cache.delete(cache.keys().next().value);
      cache.set(id, resolveIcon(id));
    }
    return cache.get(id);
  }
  onProgress(`已索引 ${stats.items} 个物品、${stats.recipes} 个配方`);
  return { stats, issues, coreSources, search, icon, itemName, recipe: id => json(recipes.get(resourceId(id))) };
}
