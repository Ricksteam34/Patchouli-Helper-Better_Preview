// Better Preview fork · modified 2026-12-31 by Ricksteam34.
import { getPack } from './catalog.js';
// Right column: a book-like two page spread preview, plus a JSON inspector.

import { h, base64ToBytes } from '../util.js';
import { getText, sortBySortnumThenName } from '../model.js';
import { renderRichText, stripCodes } from '../richtext.js';
import {
  serializeBook,
  serializeCategory,
  serializeEntry,
  bookJsonPath,
  entryFileName,
  categoryFileName,
} from '../serialize.js';

/* ------------------------------------------------------------------ helpers */

function richBlock(source, macros) {
  const div = h('div', { class: 'rich' });
  div.innerHTML = renderRichText(source, { macros });
  return div;
}

function macrosObject(project) {
  const out = {};
  for (const macro of project.macros || []) {
    if (!macro?.key) continue;
    out[macro.key] = macro.value ?? '';
  }
  return out;
}

function findAsset(project, path) {
  return (project.assets || []).find((asset) => asset.path === path) || null;
}

function itemColorFor(value) {
  let hash = 0;
  const text = String(value || '?');
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) % 360;
  return `hsl(${hash}, 38%, 58%)`;
}

import { atlas, glyphs } from '../preview-assets.js';
const makeNode = h;
var mcImages = new Map(),
  mcNames = {
    brown: '棕色',
    blue: '蓝色',
    cyan: '青色',
    gray: '灰色',
    green: '绿色',
    purple: '紫色',
    red: '红色',
  };
function mcPath(key) {
  return 'patchouli:textures/gui/book_' + key + '.png';
}
export function mcThemes(p, store) {
  const bar = h('div', { class: 'mc-choices' }),
    set = new Map();
  function refresh() {
    for (let [key, btn] of set)
      btn.setAttribute('aria-pressed', String((p.book.bookTexture || mcPath('brown')) === mcPath(key)));
  }
  for (let [key, name] of Object.entries(mcNames)) {
    let btn = h(
      'button',
      {
        class: 'mc-swatch',
        type: 'button',
        title: mcPath(key),
        dataset: { theme: key },
        onclick: () => {
          store.apply(
            (project) => {
              let b = project.book,
                previous = b.bookTexture || mcPath('brown');
              if (!b.model || b.model === previous.replace('textures/gui/', '').replace('.png', ''))
                b.model = 'patchouli:book_' + key;
              b.bookTexture = mcPath(key);
            },
            { kind: 'structure' },
          );
        },
      },
      h('img', { src: 'data:image/png;base64,' + atlas['item/book_' + key], alt: '' }),
      name,
    );
    bar.append(btn);
    set.set(key, btn);
  }
  refresh();
  return h(
    'div',
    { class: 'mc-picker' },
    h('div', { class: 'help' }, '原版书本主题 · Forge 1.20.1-85'),
    bar,
    h('div', { class: 'help' }, '点击应用到 book_texture。匹配的原版书本模型随之切换，自定义模型保留。'),
  );
}
function mcArt(stage, canvas, p, notes) {
  const b = p.book,
    art = h('canvas', { class: 'mc-paper', width: 1120, height: 736, 'aria-hidden': 'true' }),
    ctx = art.getContext('2d');
  stage.append(art);
  ctx.scale(4, 4);
  ctx.imageSmoothingEnabled = false;
  const queue = [],
    loads = new Set();
  function source(path, fallback) {
    let custom = findAsset(p, path)?.base64,
      key = path?.replace('patchouli:textures/', '').replace(/\.png$/, '');
    if (!custom && !atlas[key] && path) notes.push('未找到 ' + path + '，显示默认贴图');
    let data = custom || atlas[key] || atlas[fallback];
    let img = mcImages.get(data);
    if (!img) {
      img = new Image();
      img.src = 'data:image/png;base64,' + data;
      if (mcImages.size > 24) mcImages.clear();
      mcImages.set(data, img);
    }
    loads.add(img);
    return img;
  }
  let paper = source(b.bookTexture, 'gui/book_brown'),
    craft = source(b.craftingTexture, 'gui/crafting'),
    filler = source(b.fillerTexture, 'gui/page_filler');
  stage.dataset.theme = b.bookTexture || mcPath('brown');
  function draw(img, tw, th, u, v, w, h, x, y, alpha = 1) {
    let op = { img, tw, th, u, v, w, h, x, y, alpha };
    queue.push(op);
    return op;
  }
  function paint() {
    ctx.clearRect(0, 0, 280, 184);
    for (let { img, tw, th, u, v, w, h, x, y, alpha } of queue) {
      if (!img.naturalWidth) continue;
      let sx = img.naturalWidth / tw,
        sy = img.naturalHeight / th;
      ctx.globalAlpha = alpha;
      ctx.drawImage(img, u * sx, v * sy, w * sx, h * sy, x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }
  function sprite(...args) {
    return draw(paper, 512, 256, ...args);
  }
  sprite(0, 0, 272, 180, 4, 0);
  return {
    sprite,
    recipe: (...args) => draw(craft, 128, 256, ...args),
    fill: (x) => draw(filler, 128, 128, 0, 0, 128, 128, x - 6, 22),
    nav(x, y, u, v, w, h, title, fn) {
      let op = sprite(u, v, w, h, x, y),
        btn = makeNode('button', {
          class: 'mc-hit mc-nav',
          type: 'button',
          'aria-label': title,
          title,
          onclick: fn,
        });
      Object.assign(btn.style, {
        left: x / 2.8 + '%',
        top: y / 1.84 + '%',
        width: w / 2.8 + '%',
        height: h / 1.84 + '%',
      });
      btn.onmouseenter = () => {
        op.u = u + w;
        paint();
      };
      btn.onmouseleave = () => {
        op.u = u;
        paint();
      };
      stage.append(btn);
    },
    finish() {
      let ready = () => {
        paint();
        stage.dataset.ready = 'true';
      };
      if ([...loads].every((i) => i.complete)) ready();
      else Promise.allSettled([...loads].map((i) => i.decode())).then(ready);
    },
  };
}

// Patchouli 1.20.x logical GUI. All measurements below are in GUI pixels, not CSS pixels.
var previewObserver = null,
  mcFont,
  mcCache = new Map();
function mcColor(s, f) {
  return /^[\da-f]{6}$/i.test(String(s).replace('#', '')) ? '#' + String(s).replace('#', '') : f;
}
export function mcWidth(c) {
  if (c.codePointAt(0) > 127)
    return /[\u2e80-\u9fff\uac00-\ud7ff\uf900-\ufaff\uff01-\uff60]/u.test(c) ? 9 : 5;
  if ('!.,:;i|'.includes(c)) return 2;
  if ("'`l".includes(c)) return 3;
  if (' I[]t'.includes(c)) return 4;
  if ('"()*<>fk{}'.includes(c)) return 5;
  return c === '@' || c === '~' ? 7 : 6;
}
function mcGlyph(c, color) {
  let key = c + color,
    tile = mcCache.get(key);
  if (tile) return tile;
  mcFont ??= base64ToBytes(glyphs);
  tile = h('canvas', { width: 16, height: 16 });
  let g = tile.getContext('2d'),
    k = c.codePointAt(0) * 32;
  g.fillStyle = color;
  if (k >= mcFont.length) {
    g.font = '15px monospace';
    g.fillText(c, 0, 14, 16);
  } else
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++)
        if (mcFont[k + y * 2 + (x >> 3)] & (128 >> x % 8)) g.fillRect(x, y, 1, 1);
  if (mcCache.size > 4500) mcCache.clear();
  mcCache.set(key, tile);
  return tile;
}
function mcRuns(text, project) {
  let root = richBlock(String(text ?? '').replace(/\r?\n/g, '$(br)'), macrosObject(project)),
    rows = [[]],
    base = mcColor(project.book?.textColor, '#000000');
  function walk(node, style) {
    if (node.nodeType === 3) {
      for (let c of node.data) {
        let w = mcWidth(c) + (style.bold ? 1 : 0);
        rows.at(-1).push({ c, w, style });
      }
      return;
    }
    let cl = node.classList;
    if (node.tagName === 'BR') {
      rows.push([]);
      if (cl.contains('br2')) rows.push([]);
      return;
    }
    let st = { ...style };
    if (node.style.color) st.color = node.style.color.startsWith('var') ? base : node.style.color;
    for (let k of ['it', 'bold', 'strike', 'uline', 'obf']) if (cl.contains(k)) st[k] = true;
    if (node.tagName === 'A' || cl.contains('cmdlink')) {
      st.color = mcColor(project.book?.linkColor, '#0000ee');
      st.link = node.dataset.link || node.getAttribute('href');
      st.uline = true;
    }
    if (node.title) st.tip = node.title;
    if (cl.contains('li'))
      rows.at(-1).push({ c: ' ', w: 4 * (+node.className.slice(-1) || 1), style: st });
    for (let n of node.childNodes) walk(n, st);
    if (cl.contains('li')) rows.at(-1).push({ c: ' ', w: 4, style: st });
  }
  walk(root, { color: base });
  return rows;
}
export function mcLayout(rows, top, mode) {
  let width = 116,
    lines,
    scale,
    limit = 156 - top;
  // Retry at the first width capable of changing a break (TextLayouter.adjustScale).
  for (;;) {
    let over = Infinity;
    lines = [];
    for (let row of rows) {
      let start = 0;
      if (!row.length) lines.push([]);
      while (start < row.length) {
        let end = start,
          size = 0,
          cut = start;
        while (end < row.length) {
          let { c, w } = row[end],
            prev = row[end - 1]?.c || '';
          if (
            end > start &&
            (/[\s\-/]/.test(prev) || mcWidth(c) === 9 || mcWidth(prev) === 9) &&
            !/[（《【“‘「『〈]/.test(prev) &&
            !/[，。！？、：；）》】”’」』〉,.!?;:]/.test(c)
          )
            cut = end;
          size += w;
          if (size > width) {
            over = Math.min(over, size);
            end = /\s/.test(c) ? end + 1 : cut > start ? cut : Math.max(start + 1, end - 1);
            break;
          }
          end++;
        }
        lines.push(row.slice(start, end));
        start = end;
      }
    }
    scale = 116 / width;
    let ratio = (lines.length * 9) / Math.max(1, limit);
    if (mode !== 'RESIZE' || ratio * scale <= 1 || width > 4096) break;
    width = Math.max(width + 1, 1 + Math.min(over, Math.floor(116 * ratio)));
  }
  let clipped = mode === 'TRUNCATE' && lines.length * 9 > limit;
  if (clipped) lines.length = Math.max(0, Math.floor(limit / 9));
  return { lines, scale, clipped };
}
function mcLine(g, row, x, y, scale = 1, hit = null) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  let dx = 0;
  for (let { c, w, style: st } of row) {
    if (c !== ' ' && c !== '　') {
      let tile = mcGlyph(st.obf ? '※' : c, st.color),
        latin = c.charCodeAt(0) < 128;
      g.save();
      g.translate(dx, 0);
      if (st.it) g.transform(1, 0, -0.22, 1, 1, 0);
      let dw = latin ? Math.max(2, w - (st.bold ? 1.5 : 0.5)) : mcWidth(c) === 9 ? 8 : 4;
      function stamp(d) {
        g.drawImage(tile, 0, 0, latin ? 8 : dw * 2, 16, d, 0, dw, 8);
      }
      stamp(0);
      if (st.bold) stamp(0.5);
      g.fillStyle = st.color;
      if (st.strike) g.fillRect(0, 4, w, 0.5);
      if (st.uline) g.fillRect(0, 8, w, 0.5);
      g.restore();
      if (hit && (st.link || st.tip))
        hit(x + dx * scale, y, w * scale, 9 * scale, st.tip || st.link, st.link);
    }
    dx += w;
  }
  g.restore();
  return dx;
}
export function mcMini(holder, value, project = {}) {
  let rows = mcRuns(value, project),
    { lines } = mcLayout(rows, 0, 'NONE'),
    canvas = h('canvas', {
      width: 464,
      height: Math.min(14400, lines.length * 36),
      title: '原字号断行 · 最终缩放与页高以右侧双页为准',
    }),
    g = canvas.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.scale(4, 4);
  lines.slice(0, 400).forEach((row, i) => mcLine(g, row, 0, i * 9));
  holder.replaceChildren(canvas);
}
export function previewPageCount(p, state) {
  let s = state.ui.selection;
  if (s.kind === 'category')
    return 1 + Math.max(0, Math.ceil((p.entries.filter((v) => v.category === s.id).length - 11) / 26));
  return s.kind === 'entry'
    ? Math.max(1, Math.ceil((p.entries.find((v) => v.id === s.id)?.pages?.length || 1) / 2))
    : 1;
}
export function renderBookPreview(host, options) {
  let { project: p, state, onSelect } = options,
    ui = state.ui,
    lang = ui.lang,
    sel = ui.selection,
    book = p.book || {},
    spread = Math.min(previewPageCount(p, state) - 1, Math.floor((ui.previewPage || 0) / 2));
  let stage = h('div', { class: 'mc-stage' }),
    canvas = h('canvas', { width: 1120, height: 736 }),
    note = h('div', { class: 'mc-note' }),
    notes = [],
    g = canvas.getContext('2d');
  previewObserver?.disconnect();
  host.append(stage, note);
  stage.append(canvas);
  g.scale(4, 4);
  g.imageSmoothingEnabled = false;
  const art = mcArt(stage, canvas, p, notes);
  let head = mcColor(book.headerColor, '#333333'),
    ink = mcColor(book.textColor, '#000000'),
    X = 19,
    side = '左',
    entry = p.entries.find((v) => v.id === sel.id),
    category = p.categories.find((v) => v.id === sel.id);
  function rect(n, x, y, w, h) {
    Object.assign(n.style, {
      left: x / 2.8 + '%',
      top: y / 1.84 + '%',
      width: w / 2.8 + '%',
      height: h / 1.84 + '%',
    });
    stage.append(n);
    return n;
  }
  function hit(x, y, w, h, title, go) {
    let click = typeof go === 'function' ? go : null;
    if (typeof go === 'string') {
      if (/^https?:\/\//i.test(go)) click = () => window.open(go, '_blank', 'noopener,noreferrer');
      else {
        let id = go.split(':').pop().split('#')[0];
        if (p.entries.some((v) => v.id === id)) click = () => onSelect({ kind: 'entry', id });
      }
    }
    rect(
      makeNode(click ? 'button' : 'span', {
        class: 'mc-hit',
        title,
        onclick: click,
        'aria-label': title,
      }),
      x,
      y,
      w,
      h,
    );
  }
  function label(text, y = 0, color = head, x0 = 0, w = 116) {
    let row = Array.from(stripCodes(text || ''), (c) => ({ c, w: mcWidth(c), style: { color } })),
      len = row.reduce((v, l) => v + l.w, 0),
      scale = Math.min(1, w / (len || 1));
    mcLine(g, row, X + x0 + (w - len * scale) / 2, 18 + y, scale);
  }
  function rule(y = 30) {
    art.sprite(140, 180, 110, 3, X + 3, y, 0.8);
  }
  function leftLabel(text, xx, yy, color, w) {
    let row = Array.from(stripCodes(text || ''), (c) => ({ c, w: mcWidth(c), style: { color } }));
    mcLine(g, row, xx, yy, Math.min(1, w / (row.reduce((sum, c) => sum + c.w, 0) || 1)));
  }
  function body(text, top) {
    if (!text) return;
    let mode = String(p.bookExtra?.overflow_mode || book.overflowMode || 'RESIZE').toUpperCase();
    let { lines, scale, clipped } = mcLayout(mcRuns(text, p), top, mode);
    let detail =
      side +
      '页 ' +
      lines.length +
      ' 行' +
      (scale < 1
        ? ' · 缩至 ' + (scale * 100).toFixed(1) + '%'
        : clipped
          ? ' · 已截断'
          : top + lines.length * 9 > 156
            ? ' · 超出页高'
            : '');
    notes.push(detail);
    canvas.dataset[side === '左' ? 'left' : 'right'] = JSON.stringify({
      top,
      scale,
      lines: lines.map((r) => r.map((v) => v.c).join('')),
    });
    lines.forEach((row, j) => mcLine(g, row, X, 18 + top + j * 9 * scale, scale, hit));
  }
  const pack = getPack();
  function slot(xx, yy, id, size = 16, origin = X) {
    let k = String(id || '?')
        .split(',')[0]
        .split('#')
        .pop(),
      src =
        findAsset(p, k.replace(':', ':textures/item/') + '.png') ||
        findAsset(p, k.replace(':', ':textures/block/') + '.png');
    src = findAsset(p, k) || src;
    let built = atlas['item/' + k.split(':').pop()];
    if (!src && built && k.startsWith('patchouli:')) src = { base64: built };
    if (src?.base64)
      rect(
        h('img', { src: 'data:image/png;base64,' + src.base64, title: k }),
        origin + xx,
        18 + yy,
        size,
        size,
      );
    else if (pack && k) {
      const tile = rect(h('span', { class: 'pack-slot', title: `${pack.itemName(k)} · ${k}` }, k.split(':').pop()[0]?.toUpperCase()), origin + xx, 18 + yy, size, size);
      pack.icon(k).then(url => {
        if (url && stage.isConnected) tile.replaceChildren(h('img', { src: url, alt: k }));
      });
    }
    else if (k) label(k.split(':').pop()[0]?.toUpperCase(), yy + (size - 8) / 2, ink, xx, size);
  }
  // Capture page origin before the synchronous renderer moves to the right page.
  async function drawIngredients(id, craft, yy, origin) {
    const recipe = await pack.recipe(id);
    if (!recipe || !stage.isConnected) return;
    function put(x, y, value) {
      const one = Array.isArray(value) ? value[0] : value;
      const key = typeof one === 'string' ? one : one?.id || one?.item;
      if (typeof key === 'string' && key && !key.startsWith('#')) slot(x, yy + y, key, 16, origin);
    }
    if (craft) {
      for (let i = 0; i < 9; i++) {
        const col = i % 3, row = Math.floor(i / 3);
        const symbol = recipe.pattern?.[row]?.[col];
        put(10 + col * 19, 5 + row * 19, symbol ? recipe.key?.[symbol] : recipe.ingredients?.[i]);
      }
      put(86, 24, recipe.result ?? recipe.results);
    } else {
      put(13, 8, recipe.ingredient ?? recipe.base);
      put(85, 8, recipe.result ?? recipe.results);
    }
  }
  function page(v, index) {
    if (!v) {
      if (index % 2) art.fill(X);
      return;
    }
    canvas.dataset[index % 2 ? 'rightType' : 'leftType'] = v.type;
    let data = v.data || {},
      get = (k) => getText(data, k, lang),
      type = v.type.replace(/^patchouli:/, ''),
      title = get('title'),
      top = -4,
      placeholder = false;
    switch (type) {
      case 'empty':
        if ((data.filler ?? data.draw_filler) !== false) art.fill(X);
        return;
      case 'link':
      case 'text':
        if (index === 0) {
          label(getText(entry.data, 'name', lang));
          rule();
          top = 22;
        } else if (title) {
          label(title);
          top = 12;
        }
        if (type === 'link') {
          g.fillStyle = '#545454';
          g.fillRect(X + 8, 139, 100, 20);
          label(get('link_text') || data.url, 127, '#ffffff', 9, 98);
          if (/^https?:\/\//i.test(data.url)) hit(X + 8, 139, 100, 20, data.url, data.url);
        }
        break;
      case 'image': {
        top = 120;
        label(title, -3);
        let imgs = data.images || [],
          i = 0;
        if (data.border) art.sprite(405, 149, 106, 106, X + 5, 25);
        let img = rect(h('img', { alt: '', style: { objectFit: 'fill' } }), X + 8, 28, 100, 100);
        function show() {
          let src = findAsset(p, imgs[i]);
          img.hidden = !src?.base64;
          img.style.display = img.hidden ? 'none' : 'block';
          if (src?.base64) img.src = 'data:image/png;base64,' + src.base64;
          else label('缺少图片资源', 52);
          img.title = imgs[i] || '';
        }
        show();
        if (imgs.length > 1)
          hit(X + 8, 28, 100, 100, '点击切换图片', () => {
            i = (i + 1) % imgs.length;
            show();
          });
        break;
      }
      case 'spotlight':
        top = 40;
        label(
          title ||
            pack?.itemName(data.item)?.split(':').pop() ||
            String(data.item || '')
              .split(':')
              .pop(),
        );
        art.recipe(0, 102, 66, 26, X + 25, 28);
        slot(50, 15, data.item);
        hit(X + 49, 31, 18, 18, String(data.item || ''));
        placeholder = !pack && !p.assets?.some(
          (t) => t.path === String(data.item).replace(':', ':textures/item/') + '.png',
        );
        break;
      case 'quest':
        top = 22;
        label(title || '目标');
        rule();
        label('□  完成', 139);
        break;
      case 'relations': {
        let ids = data.entries || [];
        top = 22 + 11 * ids.length;
        label(title || '相关章节');
        rule();
        ids.forEach((id, j) => {
          let e = p.entries.find((v) => v.id === id.split(':').pop());
          label(e ? getText(e.data, 'name', lang) : id, 21 + 11 * j, ink);
          hit(X, 38 + 11 * j, 116, 10, id, id);
        });
        break;
      }
      case 'entity':
      case 'multiblock':
        top = 115;
        label(get('name') || title || data.entity);
        placeholder = true;
        if (type === 'multiblock' && data.multiblock?.pattern?.length) {
          let layers = data.multiblock.pattern,
            size = Math.min(
              9,
              90 / Math.max(1, ...layers.flat().map((s) => s.length)),
              90 / Math.max(1, layers.flat().length),
            );
          let y = 30;
          for (let layer of layers) {
            for (let row of layer) {
              Array.from(row).forEach((c, i) => {
                if (c !== ' ' && c !== '_') {
                  g.fillStyle = itemColorFor(data.multiblock.mapping?.[c] || c);
                  g.fillRect(X + (116 - row.length * size) / 2 + i * size, y, size - 0.4, size - 0.4);
                }
              });
              y += size;
            }
            y += 1;
          }
        } else label(type === 'entity' ? '◇ 实体模型' : '◇ 多方块结构', 56, '#917552');
        break;
      case 'crafting':
      case 'smelting':
      case 'blasting':
      case 'smoking':
      case 'campfire_cooking':
      case 'campfire':
      case 'stonecutting':
      case 'smithing': {
        let craft = type === 'crafting',
          step = craft ? 78 : 45,
          compact = data.recipe2 && (title || data.recipe === data.recipe2);
        top = 4 + step * (data.recipe2 ? 2 : 1) - (compact ? 23 : 13);
        placeholder = true;
        for (let j = 0; j < (data.recipe2 ? 2 : 1); j++) {
          let yy = j * (step - (compact ? 10 : 0)),
            id = data[j ? 'recipe2' : 'recipe'] || '';
          if (!j || !compact) label(title || id.split(':').pop(), yy - 6);
          if (craft) art.recipe(0, 0, 100, 62, X + 7, 20 + yy);
          else art.recipe(11, 71, 96, 24, X + 9, 22 + yy);
          hit(X, yy + 20, 116, step - 12, id);
          if (pack && id) drawIngredients(id, craft, yy, X);
        }
        break;
      }
      default:
        label('自定义模板', 52);
        notes.push(side + '页模板未解析');
        return;
    }
    if (placeholder) notes.push(side + '页模型或物品示意');
    if (top < 146) body(get('text'), top);
  }
  function listing(items, start, count, y) {
    items.slice(start, start + count).forEach((e, i) => {
      let name = getText(e.data, 'name', lang) || e.id,
        yy = y + i * 11;
      slot(1, yy, e.data.icon, 8);
      leftLabel(name, X + 12, 19 + yy, ink, 103);
      hit(X, 18 + yy, 116, 10, name, () => onSelect({ kind: 'entry', id: e.id }));
    });
  }
  function right() {
    X = 145;
    side = '右';
  }
  if (sel.kind === 'entry' && entry) {
    page(entry.pages[2 * spread], 2 * spread);
    right();
    page(entry.pages[2 * spread + 1], 2 * spread + 1);
  } else if (sel.kind === 'category' && category) {
    let entries = sortBySortnumThenName(
      p.entries.filter((e) => e.category === category.id),
      lang,
    );
    if (!spread) {
      label(getText(category.data, 'name', lang));
      rule();
      body(getText(category.data, 'description', lang), 22);
      right();
      label(lang === 'zh_cn' ? '章节' : 'Chapters');
      rule();
      listing(entries, 0, 11, 20);
    } else {
      let start = 11 + 26 * (spread - 1);
      listing(entries, start, 13, 0);
      right();
      listing(entries, start + 13, 13, 0);
    }
  } else {
    art.sprite(0, 180, 140, 31, -4, 12);
    let plate = mcColor(book.nameplateColor, '#ffdd00'),
      zh = lang === 'zh_cn';
    leftLabel(getText(book, 'name', lang) || '未命名书籍', 17, 16, plate, 116);
    let sub =
      getText(book, 'subtitle', lang) ||
      (!book.version || book.version === '0'
        ? zh
          ? '编者'
          : "Editor's Edition"
        : book.version + (zh ? ' 版' : ' Edition'));
    leftLabel(sub, 28, 24, plate, 104);
    body(getText(book, 'landingText', lang), 25);
    right();
    if (book.pamphlet) listing(sortBySortnumThenName(p.entries, lang), 0, 13, 0);
    else {
      label(zh ? '类别' : 'Categories');
      rule();
      let cats = sortBySortnumThenName(
        p.categories.filter((e) => !e.data?.parent),
        lang,
      );
      let list = [...cats, null];
      if (list.length <= 16) rule(55 + 24 * Math.ceil(list.length / 4));
      list.forEach((v, i) => {
        let xx = 12 + (i % 4) * 24,
          yy = 27 + Math.floor(i / 4) * 24;
        if (yy > 143) return;
        slot(xx, yy, v ? v.data.icon : book.indexIcon || String(book.model || 'patchouli:book_brown'));
        let name = v ? getText(v.data, 'name', lang) || v.id : zh ? '总目录' : 'Index';
        hit(
          X + xx - 2,
          16 + yy,
          20,
          20,
          name,
          v
            ? () => onSelect({ kind: 'category', id: v.id })
            : () => {
                let menu = h(
                  'dialog',
                  { class: 'mc-index' },
                  h('button', { class: 'btn tiny', onclick: () => menu.close() }, '关闭'),
                  h('h3', {}, name),
                );
                for (let item of sortBySortnumThenName(p.entries, lang))
                  menu.append(
                    h(
                      'button',
                      {
                        class: 'btn',
                        onclick: () => {
                          menu.close();
                          onSelect({ kind: 'entry', id: item.id });
                        },
                      },
                      getText(item.data, 'name', lang) || item.id,
                    ),
                  );
                menu.onclose = () => menu.remove();
                document.body.append(menu);
                menu.showModal();
              },
        );
      });
    }
  }
  function turn(dx) {
    let n = spread + dx;
    if (n >= 0 && n < previewPageCount(p, state)) options.store.setUi({ previewPage: n * 2 }, 'preview');
  }
  if (spread > 0) art.nav(0, 174, 272, 10, 18, 10, '上一页', () => turn(-1));
  if (spread + 1 < previewPageCount(p, state))
    art.nav(262, 174, 272, 0, 18, 10, '下一页', () => turn(1));
  if (sel.kind !== 'book')
    art.nav(131, 175, 308, 0, 18, 9, '返回', () =>
      onSelect(
        entry && sel.kind === 'entry'
          ? { kind: 'category', id: entry.category }
          : { kind: 'book', id: null },
      ),
    );
  art.finish();
  canvas.setAttribute('aria-label', notes.join('，'));
  note.textContent = notes.join('　/　');
  function fit() {
    let w = ui.zoom
      ? 1120
      : Math.max(
          1,
          Math.floor(
            Math.min(host.clientWidth - 20, ((host.clientHeight - 28 - note.offsetHeight) * 280) / 184),
          ),
        );
    stage.style.width = w + 'px';
    stage.style.marginTop = ui.zoom
      ? '0px'
      : Math.max(0, (host.clientHeight - 20 - note.offsetHeight - (w * 184) / 280) / 2) + 'px';
  }
  previewObserver = new ResizeObserver(fit);
  previewObserver.observe(host);
  fit();
}
export function renderJsonPreview(container, ctx) {
  previewObserver?.disconnect();
  const { project, state } = ctx;
  const lang = state.ui.lang;
  const selection = state.ui.selection;
  const i18nKeys = project.localization === 'keys' || Boolean(project.book?.i18n);

  const items = [];
  if (selection.kind === 'entry') {
    const entry = project.entries.find((e) => e.id === selection.id);
    if (entry) {
      const data = serializeEntry(project, entry, lang, { i18nKeys });
      const path = `assets/${project.modid}/patchouli_books/${project.bookId}/${lang}/${entryFileName(entry)}`;
      items.push({ label: '条目 JSON', path, data });
    }
  } else if (selection.kind === 'category') {
    const category = project.categories.find((c) => c.id === selection.id);
    if (category) {
      const data = serializeCategory(project, category, lang, { i18nKeys });
      const path = `assets/${project.modid}/patchouli_books/${project.bookId}/${lang}/${categoryFileName(category)}`;
      items.push({ label: '分类 JSON', path, data });
    }
  } else {
    const data = serializeBook(project, project.primaryLanguage, { i18nKeys });
    items.push({ label: 'book.json', path: bookJsonPath(project), data });
  }

  for (const item of items) {
    container.appendChild(
      h(
        'div',
        { class: 'json-view' },
        h(
          'div',
          { class: 'row', style: { marginBottom: '6px' } },
          h('span', { class: 'tag accent' }, item.label),
          h(
            'span',
            { class: 'mono faint', style: { fontSize: '11px', wordBreak: 'break-all' } },
            item.path,
          ),
        ),
        h('div', { class: 'json-file', html: highlightJson(JSON.stringify(item.data, null, 2)) }),
      ),
    );
  }
}

export function highlightJson(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(
      /("(\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+\-]?\d+)?)/g,
      (match) => {
        let cls = 'n';
        if (/^"/.test(match)) cls = /:$/.test(match) ? 'k' : 's';
        else if (/true|false|null/.test(match)) cls = 'b';
        return `<span class="${cls}">${match}</span>`;
      },
    );
}
