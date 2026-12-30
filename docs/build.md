# 构建与发布

本项目只有两种产物，都不需要 Rust / 安装包：

## 1. 单文件 HTML（发布用）

```bash
npm ci
npm run build:html
# → dist/Patchouli-Helper.html （v0.3.0 约 3.3 MiB）
```

打包过程（`scripts/build-html.mjs`）：

1. `esbuild` 把 `web/js/main.js` 及其依赖打成单个 IIFE（`minify: true`）
2. 读取 `web/index.html`，把 `<link rel="stylesheet">` / `<link rel="icon">` / `<script type="module">`
   换成内联的 `<style>` / data-URI 图标 / `<script>`
3. 内嵌 `web/js/preview-assets.js` 的 Patchouli 图集、点阵字形和许可证，写出单个 `.html`。基本编辑预览无需本地游戏；原版/模组图鉴需用户选择本地 JAR 或文件夹，不随发行版提供游戏资源。

> 注意：替换必须用函数形式 `replace(x, () => js)`。压缩后的 JS 里含有 `$&`、`$'` 等序列，
> 直接传字符串会被 `String.replace` 当成占位符展开，把匹配到的文本（例如 `</body>`）插进脚本里。

## 2. 直接部署静态站点（可选）

`web/` 本身就是可直接托管的静态站点（无构建步骤）：

```bash
npm run dev          # 本地 http://127.0.0.1:4173
```

放到任何静态托管（GitHub Pages / Cloudflare Pages / Nginx）都能用，
把仓库的 `web/` 目录作为站点根目录即可。若托管在子路径，记得同步调整 `index.html` 里的相对路径（当前全部是 `./` 相对引用，可直接用）。

## 校验

```bash
npm test             # 核心与预览单测
npm run dev &        # 起服务器
npm run ui:check     # 界面断言（http）
npm run check:html   # 界面断言（file:// 单文件产物）
```

> 上面几处数字（体积、单测数、断言数）以发布物实测为准：改完记得同时更新 README 与本文。

发布时请一并附上源码链接、第三方声明和许可证。版本号来自 `package.json`，同步更新锁文件和 `docs/release-notes-vX.Y.Z.md`。

## v0.3.0 发布检查

1. 执行 `npm test`、`npm run build:html`、`npm run check:html`。
2. 执行 `npm run release:pack`，将 HTML、README、文档、LICENSE、THIRD_PARTY_NOTICES 和 `licenses/` 打包到 `release/v0.3.0/`。脚本只打包允许列表中的文件，不带入本地 JAR、工程文件、浏览器状态或凭据。
3. 脚本同时生成 `SHA256SUMS.txt`，确保 ZIP 内 HTML 与 `dist` 完全相同。
4. 提交源码、文档和 `dist`，创建对应版本标签。Release 上传 HTML、ZIP 与校验文件，正文使用当前更新说明。源码由标签对应的 GitHub Source code 附件提供。
5. 重新下载公开附件，核对 SHA-256、附件名及 Release 的正式发布状态。
