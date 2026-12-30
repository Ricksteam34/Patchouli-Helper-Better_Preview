// Context-sensitive help for schema fields and hand-built controls. No project data is mutated.
const hints = {
  modid: '资源命名空间。用小写英文、数字、下划线或短横线，通常与模组 ID 一致。|mymod',
  bookId: '这本书在模组中的唯一标识，也是 patchouli_books 下的目录名。不要带冒号或扩展名。|guide → mymod:guide',
  profile: '按游戏和加载器选择导出配置。它决定资源包和数据包的格式版本，不会安装模组。|Forge 1.20.1',
  project: '仅用于辨认本地工程，不改变游戏内书名或资源路径。|魔法手册·翻译稿',
  localization: '文件夹模式按语言保存 JSON；语言键模式将文本写入 lang 文件，正文引用翻译键。',
  languages: '选择要维护的语言。★ 标记主语言，切换语言后可分别填写译文。|en_us、zh_cn',
  chinese: '创建工程时同时建立 zh_cn 内容，方便在中英文之间切换。',
  categoryId: '分类的相对路径，使用小写字符，不带命名空间和 .json 后缀。|basics → categories/basics.json',
  entryId: '条目在 entries 下的相对路径。不要写命名空间或 .json；修改时检查其他页面的内链。|basics/tools → mymod:basics/tools',
  category: '选择这篇条目归属的分类。导出时会写入分类的完整资源 ID。|mymod:basics',
  macroKey: '定义可在书中复用的缩写。正文通过 $(宏名) 调用，避免与内置格式码重名。|potato → $(potato)',
  macroValue: '调用宏时展开的文本，可带颜色和格式码。不要循环引用自身。|$(#F00)土豆$()',
  macros: '把重复出现的文字或格式保存为宏。左侧写宏名，右侧写替换内容。|$(potato) → $(item)土豆$()',
  name: '读者看到的名称，不是资源 ID。按当前编辑语言填写。|初识炼金术',
  landingText: '打开书时左页的导语。支持 Patchouli 富文本和宏。|欢迎阅读！$(br2)从右侧选择类别。',
  creativeTab: '指定书本出现的创造模式物品栏标签，填写已注册的资源 ID。|minecraft:tools_and_utilities',
  version: '书本的版次，不是 Minecraft 版本。数字可用于生成版次副标题。|2',
  subtitle: '首页铭牌上书名下方的文字。按语言填写；留空时使用默认版次。|炼金篇 · 第二版',
  advancementsTab: '关联游戏进度页面，填写对应根进度的完整 ID。|minecraft:story/root',
  bookTexture: '书本 GUI 图集。使用包含 textures/ 和 .png 的完整资源路径，不是本地文件名。|patchouli:textures/gui/book_brown.png',
  model: '背包中书本物品使用的模型，不是翻开后的 GUI 背景。省略 models/item/ 和 .json。|patchouli:book_brown',
  customBookItem: '将手册关联到已注册的自定义物品。没有对应物品时留空。|mymod:guide_book',
  fillerTexture: '单数页条目的空白右页或填充页显示的纹理，填写完整 PNG 路径。|patchouli:textures/gui/page_filler.png',
  craftingTexture: '配方格和展示框使用的图集，需遵循原版图集布局。|patchouli:textures/gui/crafting.png',
  indexIcon: '首页总目录按钮使用的物品图标，填写物品注册 ID。|minecraft:book',
  useResourcePack: '从资源包加载分类和条目。当前导出流程会启用此选项；书籍声明仍放在 data 下。',
  i18n: '启用后，游戏把书中可翻译的文本视为语言键，需提供对应语言文件。|book.mymod.guide.name',
  showProgress: '是否显示阅读或解锁进度条。游戏中的可见性还取决于进度配置。',
  useBlockyFont: '请求游戏使用方块风格字体。资源包和客户端字体设置可能改变字宽与换行。',
  pauseGame: '阅读时请求暂停单人游戏；不能暂停多人服务器。',
  showToasts: '解锁新内容时是否显示游戏右上角的通知。',
  dontGenerateBook: '阻止自动生成默认手册物品。计划使用自定义入口时再开启。',
  pamphlet: '小册子模式让首页直接列出条目。只保留一个分类。',
  openSound: '打开手册时播放的声音事件 ID，不是音频文件路径。|patchouli:book_open',
  flipSound: '翻页时播放的声音事件 ID。|patchouli:book_flip',
  description: '读者进入分类后看到的介绍，支持富文本。|本章介绍$(item)工具$()。',
  icon: '目录中代表分类或条目的图标。常用已注册物品的完整 ID。|minecraft:oak_log',
  sortnum: '控制同级列表的顺序。填写整数，较小值排在前面。|0、10、20',
  parent: '上一级分类的完整 ID。顶层分类留空，不要指向自身或构成循环。|mymod:basics',
  flag: '按配置标记决定内容是否加载。只填写模组已定义的标记表达式，不需要条件时留空。|mymod:enable_magic',
  secret: '未满足解锁条件时完全隐藏该项，而非只标记为锁定。',
  advancement: '玩家取得指定进度后才解锁此内容。填写进度资源 ID，不带文件后缀。|minecraft:story/root',
  turnin: '与条目交还行为关联的进度 ID。仅在模组配套定义了对应进度时填写。|mymod:guide/turn_in',
  priority: '将条目标记为高优先级，置顶并使用斜体提示。',
  readByDefault: '让此条目默认视为已读，不必由玩家逐页打开来清除未读标记。',
  anchor: '为这页定义条目内唯一的跳转标记。这里只填标记，不要带 #。|tools → $(l:mymod:basics#tools)查看工具$()',
  title: '这一页的标题。普通文本首页使用条目名，其他页可单独命名。|制作步骤',
  text: '正文或组件下方的说明。$(br) 换行，$(br2) 分段，$() 清除格式。|使用$(item)铁锭$()。$(br2)下一步……',
  recipe: '填写配方 ID，不一定等于产物 ID。需与所选页型对应；省略 recipes/ 和 .json。|minecraft:crafting_table',
  recipe2: '同页的第二个同类配方 ID。留空只显示第一个，添加后会减少正文空间。|minecraft:chest',
  link_recipe: '将该物品或第一份配方的产物关联到本页，方便从物品查阅手册。',
  link_recipe2: '是否将第二份配方的产物关联到本页。未填写第二份时无需设置。',
  item: '物品的注册 ID，包含命名空间。不要填显示名或配方路径。|minecraft:diamond_sword',
  images: '逐张填写图片的完整资源路径，按回车添加。多张图片可在同页切换。|mymod:textures/gui/entries/tools.png',
  border: '为页面图片绘制当前主题的装饰边框。',
  entity: '填写实体类型的注册 ID，不是对应的刷怪蛋物品。|minecraft:cow',
  scale: '实体显示倍率。1 为原始比例，小数缩小，负数可上下翻转。|0.75',
  offset: '调整实体模型的垂直位置。默认 0，在游戏中微调避免裁切。|0.5',
  rotate: '是否允许读者在游戏中旋转实体模型。',
  default_rotation: '实体初始朝向，使用角度数值，不带度数符号。|-45',
  enable_visualize: '允许读者在游戏世界中显示多方块结构的搭建参考。',
  multiblock_id: '引用模组已注册的多方块结构，与下方内联结构 JSON 二选一。|mymod:altar',
  multiblock: '内联结构对象。pattern 按层、按行描述方块，mapping 指定符号对应的方块。与结构 ID 二选一。|{"pattern":[["0"]],"mapping":{"0":"minecraft:stone"}}',
  url: '按钮指向的完整网页地址，包含协议。|https://example.com/guide',
  link_text: '网页按钮上的可见文字，不要在这里填写网址。|查看完整教程',
  entries: '关联条目的资源 ID，逐个输入并按回车添加，不含 .json 后缀。|mymod:basics/tools',
  trigger: '目标页用于判断完成状态的进度 ID；没有相应进度时可留空使用手动完成。|mymod:story/first_tool',
  draw_filler: '开启时显示书本配置的填充纹理，关闭则保留空白页。',
};

const colors = {
  textColor: '正文|000000', headerColor: '页面标题|333333', nameplateColor: '首页铭牌文字|FFDD00',
  linkColor: '普通链接|0000EE', linkHoverColor: '鼠标悬停时的链接|8800EE',
  progressBarColor: '进度条已完成部分|FFFF55', progressBarBackground: '进度条底色|DDDDDD', entryColor: '条目名称|FFAA00',
};
for (const [key, value] of Object.entries(colors)) {
  const [name, example] = value.split('|');
  hints[key] = `${name}的颜色。填写六位十六进制 RGB，不带 #。|${example}`;
}

const manual = [
  ['模组 ID', 'modid'], ['书 ID', 'bookId'], ['目标版本', 'profile'], ['工程名', 'project'],
  ['本地化模式', 'localization'], ['语言列表', 'languages'], ['分类 id', 'categoryId'],
  ['条目 id', 'entryId'], ['所属分类', 'category'], ['同时创建简体中文', 'chinese'], ['文本宏', 'macros'],
];
const pages = {
  text: '纯文字阅读页，可使用颜色、段落、链接和列表。', crafting: '展示工作台合成表，填写有序或无序合成配方 ID。',
  smelting: '展示熔炉烧炼配方。', blasting: '展示高炉冶炼配方。', smoking: '展示烟熏炉烹饪配方。',
  campfire: '展示营火烹饪配方。', stonecutting: '展示切石机配方。', smithing: '展示锻造台配方。',
  spotlight: '展示指定物品及说明，使用物品 ID。', image: '展示一张或多张资源图片及说明。',
  entity: '展示游戏内实体，可设置角度与缩放。', multiblock: '展示多方块结构，支持注册 ID 或内联 JSON。',
  link: '在说明下方添加网页按钮。', relations: '列出可跳转的相关条目。', quest: '展示可完成的目标与状态。',
  empty: '插入留白，以调整下一页所在的左右位置。',
};
const selector = '.field > label, label.switch, .card-head h3, input, textarea, select, .page-index';
function describe(el) {
  if (!el) return null;
  const field = el.closest('[data-field-key], .field:not(.field .field)');
  const label = field?.querySelector(':scope > label') || el.closest('label') || el;
  const title = label.matches('label,h3') ? label.textContent.replace(/\*?i18n$/, '').replace(/\*$/, '').trim() : '';
  let key = field?.dataset.fieldKey || manual.find(([start]) => title.startsWith(start))?.[1];
  if (el.placeholder?.startsWith('宏名')) key = 'macroKey';
  if (el.placeholder?.startsWith('替换内容')) key = 'macroValue';
  const select = el.matches('.page-index') ? el.parentElement.querySelector('select') : el;
  if (select?.matches('select') && (select.closest('.page-card-head') || select.options[0]?.value.startsWith('patchouli:'))) {
    const type = select.value.replace(/^patchouli:/, '');
    return ['页型 · ' + (select.selectedOptions[0]?.textContent || type),
      (pages[type] || '由模组模板定义布局和字段。') + (select.closest('.page-card-head') ? '切换后请检查本页字段。' : '选好后点击「添加页」。'), select.value];
  }
  if (!Object.hasOwn(hints, key)) return null;
  const [body, sample] = hints[key].split('|');
  return [title || (key === 'macroKey' ? '宏名' : '宏替换内容'), body, sample];
}

/** Call once. Delegated listeners also handle fields created after a selection or language change. */
export function installFieldTips() {
  if (document.getElementById('ph-field-tip')) return;
  const style = document.createElement('style');
  style.textContent = `
    #ph-field-tip{position:fixed;z-index:2147483647;pointer-events:none;box-sizing:border-box;
      max-width:min(330px,calc(100vw - 20px));max-height:calc(100vh - 20px);overflow:hidden;
      padding:9px 12px;color:#f3eaff;background:#160b25;border:2px solid #8652cc;
      box-shadow:0 0 0 2px #090610,inset 0 0 0 1px #331852,3px 4px 0 #0007;
      font:13px/1.6 var(--font-ui,system-ui);overflow-wrap:anywhere;text-shadow:1px 1px #000}
    #ph-field-tip[hidden]{display:none}
    #ph-field-tip strong{display:block;color:#ffd974;font-weight:700}
    #ph-field-tip code{display:block;color:#91ecc3;font:12px/1.5 var(--font-mono,monospace);margin-top:4px;white-space:pre-wrap}
    label[data-ph-hint]:not(.switch),h3[data-ph-hint]{cursor:help}
    [data-ph-hint]:focus-visible{outline:2px solid #b590ff;outline-offset:2px}`;
  document.head.append(style);
  const tip = document.createElement('div');
  tip.id = 'ph-field-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.append(tip);
  let active;
  function hide() {
    if (active) {
      const ids = (active.getAttribute('aria-describedby') || '').split(/\s+/).filter(id => id && id !== tip.id);
      if (ids.length) active.setAttribute('aria-describedby', ids.join(' '));
      else active.removeAttribute('aria-describedby');
    }
    active = null;
    tip.hidden = true;
  }
  function show(el) {
    hide();
    const info = describe(el);
    if (!info) return;
    active = el;
    const [title, body, sample] = info;
    const heading = document.createElement('strong');
    heading.textContent = title;
    tip.replaceChildren(heading, document.createTextNode(body));
    if (sample) {
      const code = document.createElement('code');
      code.textContent = '示例：' + sample;
      tip.append(code);
    }
    el.setAttribute('aria-describedby', `${el.getAttribute('aria-describedby') || ''} ${tip.id}`.trim());
    tip.hidden = false;
    const r = el.getBoundingClientRect();
    const width = tip.offsetWidth, height = tip.offsetHeight;
    const x = r.right + width + 20 <= innerWidth ? r.right + 10 : r.left - width - 10;
    const y = x < 10 ? (r.bottom + height + 20 <= innerHeight ? r.bottom + 10 : r.top - height - 10) : r.top;
    tip.style.left = Math.max(10, Math.min(innerWidth - width - 10, x < 10 ? r.left : x)) + 'px';
    tip.style.top = Math.max(10, Math.min(innerHeight - height - 10, y)) + 'px';
  }
  const target = event => event.target.closest?.(selector);
  document.addEventListener('mouseover', event => {
    const el = target(event);
    if (el && el !== active && !el.matches('input,textarea')) show(el);
    else if (el?.placeholder?.match(/^(宏名|替换内容)/)) show(el);
  });
  document.addEventListener('mouseout', event => {
    if (active && active.contains(event.target) && !active.contains(event.relatedTarget)) hide();
  });
  document.addEventListener('focusin', event => show(target(event)));
  document.addEventListener('focusout', hide);
  document.addEventListener('change', event => { if (event.target === active && active.matches('select')) show(active); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') hide(); });
  document.addEventListener('input', hide);
  document.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  function mark(root) {
    const labels = '.field > label, label.switch, .card-head h3';
    for (const el of [root, ...root.querySelectorAll(labels)]) {
      if (!el.matches(labels) || !describe(el)) continue;
      el.dataset.phHint = '';
      if (!el.matches('.switch') && !el.hasAttribute('tabindex')) el.tabIndex = 0;
    }
  }
  mark(document.body);
  new MutationObserver(records => {
    if (active && !active.isConnected) hide();
    for (const record of records) {
      if (record.target === tip) continue;
      for (const node of record.addedNodes) if (node.nodeType === 1) mark(node);
    }
  }).observe(document.body, {childList: true, subtree: true});
}
