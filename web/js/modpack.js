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
async function directory(file) {
  const tail = await viewAt(file, Math.max(0, file.size - 65557), Math.min(file.size, 65557));
  let end = tail.byteLength - 22;
  for (; end >= 0; end--) {
    if (u32(tail, end) === 0x06054b50 && end + 22 + u16(tail, end + 20) === tail.byteLength) break;
  }
  if (end < 0 || u32(tail, end + 4)) throw Error('无效或分卷 ZIP');
  const count = u16(tail, end + 10), size = u32(tail, end + 12), start = u32(tail, end + 16);
  if (count === 65535 || size > 32 * MiB || start + size > file.size - tail.byteLength + end) {
    throw Error('不支持 ZIP64 或超大目录');
  }
  const dir = await viewAt(file, start, size);
  const entries = [];
  for (let i = 0, pos = 0; i < count; i++) {
    if (u32(dir, pos) !== 0x02014b50) throw Error('目录已损坏');
    const len = u16(dir, pos + 28), next = pos + 46 + len + u16(dir, pos + 30) + u16(dir, pos + 32);
    if (next > size) throw Error('目录不完整');
    const path = normalize(decoder.decode(new Uint8Array(dir.buffer, pos + 46, len)));
    if (len <= 1024 && safe(path) && /\.(json|png)$/i.test(path)) {
      entries.push({ file, path, start, method: u16(dir, pos + 10), flags: u16(dir, pos + 8),
        crc: u32(dir, pos + 16), packed: u32(dir, pos + 20), size: u32(dir, pos + 24),
        offset: u32(dir, pos + 42) });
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

function resultId(recipe) {
  const result = recipe.result ?? recipe.results ?? recipe.output;
  const value = Array.isArray(result) ? result[0] : result;
  return resourceId(typeof value === 'string' ? value : value?.id ?? value?.item);
}

/** Mount selected folders, individual ZIP/JAR files or loose assets. Last overlay wins. */
export async function mountPack(files, onProgress = () => {}) {
  const stats = { items: 0, recipes: 0, archives: 0, errors: 0 };
  const names = { zh_cn: new Map(), en_us: new Map() };
  const items = new Set(), textures = new Map(), models = new Map(), recipes = new Map();
  const languages = [], outputs = new Map(), failed = new WeakSet();
  function fail(ref) {
    if (failed.has(ref)) return;
    failed.add(ref);
    stats.errors++;
  }
  async function json(ref, limit = MiB) {
    if (!ref || failed.has(ref)) return null;
    try {
      const obj = JSON.parse(decoder.decode(await read(ref, limit)));
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('无效 JSON');
      return obj;
    } catch { fail(ref); return null; }
  }
  function register(ref) {
    const m = ref.path.match(/(?:^|\/)(assets|data)\/([a-z0-9_.-]+)\/([a-z0-9_./-]+)$/);
    if (!m) return;
    const [, root, ns, path] = m;
    if (root === 'data') {
      const recipe = path.match(/^recipes?\/(.+)\.json$/);
      if (recipe) recipes.set(`${ns}:${recipe[1]}`, ref);
      return;
    }
    const lang = path.match(/^lang\/(zh_cn|en_us)\.json$/);
    if (lang) languages.push([lang[1], ref]);
    const model = path.match(/^models\/(.+)\.json$/), png = path.match(/^textures\/(.+)\.png$/);
    const key = model?.[1] ?? png?.[1];
    if (!key) return;
    (model ? models : textures).set(`${ns}:${key}`, ref);
    if (key.startsWith('item/')) items.add(`${ns}:${key.slice(5)}`);
  }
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
  })
    .sort((a,b) => a.priority - b.priority);
  for (let i = 0; i < inputs.length; i++) {
    const { file, path, archive } = inputs[i];
    if (archive) {
      onProgress(`正在索引 ${i+1}/${inputs.length} · ${file.name}`);
      try {
        const entries = await directory(file);
        for (const entry of entries) register(entry);
        stats.archives++;
      } catch { fail(file); }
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
    for (let depth = 0; depth < 12 && models.has(key); depth++) {
      const model = await json(models.get(key));
      if (!model) break;
      for (const [slot, value] of Object.entries(model.textures || {})) {
        if (!vars.has(slot) && typeof value === 'string') vars.set(slot, value);
      }
      key = resourceId(model.parent);
    }
    const candidates = ['layer0', 'all', 'side', 'front', 'particle', ...vars.keys()];
    let ref;
    for (const slot of candidates) {
      let value = vars.get(slot);
      for (let depth = 0; depth < 12 && value?.startsWith('#'); depth++) value = vars.get(value.slice(1));
      ref = textures.get(resourceId(value));
      if (ref) break;
    }
    ref ||= textures.get(`${ns}:item/${path}`) || textures.get(`${ns}:block/${path}`);
    if (!ref || failed.has(ref)) return '';
    try {
      const bytes = await read(ref, 4 * MiB);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      if (view.getUint32(0) !== 0x89504e47 || view.getUint32(4) !== 0x0d0a1a0a ||
          view.getUint32(12) !== 0x49484452 || view.getUint32(16) * view.getUint32(20) > 16777216) {
        throw Error('无效或过大的 PNG');
      }
      return `data:image/png;base64,${bytesToBase64(bytes)}`;
    } catch { fail(ref); return ''; }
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
  return { stats, search, icon, itemName, recipe: id => json(recipes.get(resourceId(id))) };
}
