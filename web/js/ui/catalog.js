// Read-only session catalog. Nothing here is part of the project or its export.
import { createCatalogResources } from '../catalog-resources.js';
import { h, debounce } from '../util.js';

let pack = null;
const resources = createCatalogResources();
export const getPack = () => pack;
let openCatalog;
let openCore;
export const chooseCore = () => openCore();

export function addLookup(wrapper, input, key) {
  const recipe = /^(recipe|recipe2)$/.test(key);
  if (!recipe && !['icon', 'item', 'customBookItem', 'indexIcon'].includes(key)) return;
  const button = h('button', {
    type: 'button', class: 'btn tiny', title: `按 ID 或物品名查找${recipe ? '配方' : '物品'}`,
    onclick: () => openCatalog(recipe ? 'recipe' : 'item', input),
  }, '查找');
  wrapper.append(h('div', { class: 'catalog-field' }, input, button));
}

export function installCatalog(refresh, toast) {
  const action = (text, onclick) => h('button', { type: 'button', class: 'btn', onclick }, text);
  const picker = h('input', { id: 'pack-files', type: 'file', webkitdirectory: true, multiple: true, hidden: true });
  const corePicker = h('input', { id:'core-files', type:'file', accept:'.jar,.zip', multiple:true, hidden:true });
  const status = h('div', { role: 'status', class: 'catalog-status' });
  const summary = h('summary');
  const details = h('pre', {style: {whiteSpace:'pre-wrap', overflowWrap:'anywhere', maxHeight:'150px', overflow:'auto'}});
  const report = h('details', {hidden:true}, summary, details);
  let reported = 0;
  function updateIssues(index) {
    const count = index?.stats.errors || 0;
    reported = count;
    report.hidden = !count;
    summary.textContent = `读取异常 ${count} 处 · 展开查看路径和原因（最多 200 条）`;
    details.textContent = index?.issues.join('\n') || '';
  }
  const query = h('input', { type: 'search', placeholder: '输入 ID、中文名或英文名', 'aria-label': '搜索图鉴' });
  const list = h('div', { class: 'catalog-list' });
  const close = action('关闭', () => dialog.close());
  const mount = action('选择文件夹', () => picker.click());
  const coreMount = action('导入原版核心 JAR', () => corePicker.click());
  coreMount.id = 'catalog-core-mount';
  const unmount = action('卸载整合包', () => replace('folder', []));
  const coreUnmount = action('移除核心', () => replace('core', []));
  coreUnmount.id = 'catalog-core-remove';
  const coreHint = h('p', {class:'catalog-status'}, '选择与整合包相同版本的客户端 JAR（通常在 .minecraft/versions/<版本>/<版本>.jar）。服务端核心可补充配方，但通常不含贴图。原版核心常只含英文名；中文名需本地资源包提供。多选会一起替换此前导入的核心，文件仅本机读取。');
  const items = action('物品', () => switchTo('item'));
  const recipes = action('配方', () => switchTo('recipe'));
  const hint = h('div');
  const dialog = h('dialog', { id: 'catalog', 'aria-label': '整合包图鉴' },
    h('div', { class: 'catalog-bar' }, h('strong', {}, '整合包图鉴'), mount, coreMount, close),
    h('div', {class:'catalog-bar'}, unmount, coreUnmount),
    status, coreHint, report, h('div', { class: 'catalog-bar' }, items, recipes, query), hint, list);
  dialog.append(picker, corePicker);
  document.body.append(dialog);
  let kind = 'item', target = null, busy = false;
  function describe() {
    const s = pack?.stats;
    updateIssues(pack);
    const sources = resources.sources;
    status.textContent = s ? `${s.archives} 个归档 · ${s.items} 个物品 · ${s.recipes} 个配方 · 核心 ${sources.cores.join('、') || '未单独导入'}` :
      '可先导入原版核心 JAR，或选择整合包根目录 / mods 文件夹。资源不上传、不写入工程，刷新后需重新挂载。';
    unmount.hidden = !sources.folders;
    coreUnmount.hidden = !sources.cores.length;
    mount.textContent = sources.folders ? '更换文件夹' : '选择文件夹';
    coreMount.textContent = sources.cores.length ? '更换原版核心 JAR' : '导入原版核心 JAR';
  }
  function switchTo(next) {
    kind = next;
    items.disabled = !!target && kind === 'recipe';
    recipes.disabled = !!target && kind === 'item';
    items.setAttribute('aria-pressed', kind === 'item');
    recipes.setAttribute('aria-pressed', kind === 'recipe');
    query.placeholder = kind === 'item' ? '物品 ID / 中文名 / 英文名' : '配方 ID / 产物 ID / 产物名';
    draw();
    query.focus();
    query.select();
  }
  async function choose(id) {
    if (target?.isConnected) {
      const input = target;
      dialog.close();
      input.focus();
      input.value = id;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    } else {
      try { await navigator.clipboard.writeText(id); hint.textContent = `已复制 ${id}`; }
      catch { query.value = id; query.select(); hint.textContent = '请按 Ctrl+C 复制选中的 ID'; }
    }
  }
  function draw() {
    list.replaceChildren();
    list.scrollTop = 0;
    const rows = pack?.search(kind, query.value, 61) || [];
    hint.textContent = !pack ? '尚未挂载' : !rows.length ? '未找到匹配项，试试缩短关键词。' :
      `${rows.length > 60 ? '仅显示前 60 项' : rows.length + ' 项'} · ${target ? '选择以填入当前字段' : '选择以复制 ID'}`;
    for (const { id, name, output } of rows.slice(0, 60)) {
      const tile = h('span', { class: 'catalog-tile' }, '?');
      const row = h('button', { type: 'button', class: 'catalog-row', onclick: () => choose(id) }, tile,
        h('span', {}, h('b', {}, name || id), h('code', {}, id)),
        kind === 'recipe' && output ? h('small', {}, `→ ${output}`) : null);
      list.append(row);
      if (output) pack.icon(output).then(src => {
        if (row.isConnected && !busy && pack.stats.errors !== reported) updateIssues(pack);
        if (src && row.isConnected) tile.replaceChildren(h('img', { src, alt: '' }));
      });
    }
  }
  const delayed = debounce(draw, 100);
  query.oninput = delayed;
  dialog.onkeydown = e => {
    e.stopPropagation();
    if (e.key === 'Enter' && e.target === query && !e.isComposing) {
      delayed.cancel(); draw(); list.firstElementChild?.click();
    }
  };
  dialog.onclose = () => {
    if (dialog.open) return;
    target = null; delayed.cancel(); list.replaceChildren();
  };
  openCatalog = (next, input = null) => {
    target = input;
    query.value = input?.value || '';
    if (!busy) describe();
    dialog.showModal();
    switchTo(next);
  };
  document.getElementById('pack-search').onclick = () => openCatalog('item');
  document.getElementById('pack-mount').onclick = () => { openCatalog('item'); if (!busy) picker.click(); };
  openCore = () => { openCatalog('item'); if (!busy) corePicker.click(); };
  async function replace(group, files) {
    if (busy) return;
    busy = true;
    const controls = [mount, unmount, coreMount, coreUnmount];
    controls.forEach(button => { button.disabled = true; });
    try {
      pack = await resources.replace(group, files, text => { status.textContent = text; });
      refresh(); describe();
      if (dialog.open) draw(); else toast('图鉴资源已更新', 'ok');
    } catch (error) {
      status.textContent = error.message + (pack ? ' 已保留上次挂载。' : '');
      if (!dialog.open) toast(status.textContent, 'err');
    } finally { busy = false; controls.forEach(button => { button.disabled = false; }); }
  }
  function select(group, input) {
    if (!input.files.length || busy) return;
    const files = Array.from(input.files);
    input.value = '';
    return replace(group, files);
  }
  picker.onchange = () => select('folder', picker);
  corePicker.onchange = () => select('core', corePicker);
}
