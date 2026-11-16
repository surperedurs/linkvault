# LinkVault 智能书签

基于 Joplin 笔记架构的书签收藏系统（方案 B）：**Joplin 桌面插件**（收藏库 UI）+ **Chrome 浏览器扩展**（一键保存智能书签），经本地 REST API 互通，数据全部落在 Joplin 笔记中，可随 Joplin 同步（含 E2EE）。

- 桌面插件：收藏库卡片/列表视图、详情抽屉、添加收藏、批量管理（移动/标签/删除撤销）、明暗主题。
- 浏览器扩展：主 CTA「一键保存智能书签」（AI 摘要与标签、离线内容快照、我的想法、稍后阅读/星标、AI 标签建议）；辅助区集成官方 Web Clipper 六种剪藏（简易正文 / 完整网页 Markdown / 完整网页 HTML / 选中内容 / 框选截图 / 仅存网址）；popup 浅色/深色。
- 数据契约：frontmatter 笔记（`clip_mode` / `ai_summary` / `snapshot` 等），收藏夹映射 Joplin 笔记本。
<img width="2967" height="1752" alt="image" src="https://github.com/user-attachments/assets/96b7110d-5ea1-4064-922d-0dd623c3e948" />
<img width="611" height="906" alt="image" src="https://github.com/user-attachments/assets/b77a8eaf-ae9e-436c-aa83-940f65301efa" />

## 目录结构

```
linkvault/
├─ shared/            # 两端共用：数据契约 contract.ts、AI 工具 ai.ts、视觉规范 lv.css
├─ desktop/src/       # Joplin 插件：index.ts（入口/设置/命令）、data.ts（数据层）、bridge.ts（AI 桥）、webview.tsx（收藏库 UI）
├─ extension/src/     # MV3 扩展：background.ts（保存管线）、popup.tsx（popup UI）、rest.ts（REST 客户端）、extract.ts（页面提取/框选）、ai.ts
├─ tools/             # 构建与端到端测试脚本
├─ dist/              # 桌面插件产物（index.js / webview.js / icons）
├─ dist-extension/    # 扩展产物（加载已解压的扩展程序用此目录）
├─ LinkVault.jpl      # 桌面插件安装包
└─ test-artifacts/    # 测试截图（桌面明暗、popup 明暗/未连接）
```

## 构建

```bash
npm install
npm run build        # 产出 LinkVault.jpl 与 dist-extension/
npm run typecheck    # 可选：TypeScript 校验
```

要求 Node.js ≥ 18。构建不依赖网络（esbuild 本地打包）。

## 安装桌面插件（Joplin ≥ 3.4.2）

1. Joplin → 工具 → 选项 → 插件 → 「从文件安装」选择 `LinkVault.jpl`（或拖入），重启 Joplin。
2. 打开收藏库：笔记工具栏的 LinkVault 图标、工具菜单「打开 LinkVault 收藏库」，或命令面板同名命令。工作台**内嵌在主编辑区**（与 Collections 工作台同款形态）：选中「LinkVault 工作台」笔记即进入卡片视图；点击普通笔记仍是原生编辑器，不被遮挡。
3. 选项 → 「LinkVault 智能书签」配置：
   - **AI 服务**：`off` 仅内容摘要；`openai` 兼容接口（填接口地址/Key/模型）后生成 AI 摘要与标签。
   - **工作台主题**、**默认收藏夹**。
4. 供浏览器扩展写入：选项 → 剪藏服务 → 启用「剪藏服务」，复制 **Token**（REST 端口默认 41184）。
5. 插件同时在 `127.0.0.1:41185` 启动 AI 桥（`/ping` `/ai` `/open` `/panel`），使用同一 Token 鉴权（请求头 `X-LV-Token`），仅监听本机。

首次启动会自动创建根笔记本 `LinkVault` 及子笔记本：收件箱 / 技术开发 / 设计灵感 / 研究资料 / 稍后阅读，以及一条「LinkVault 工作台」笔记（内嵌视图入口，不计入收藏）。

## 安装浏览器扩展（Chrome ≥ 116）

1. 地址栏打开 `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 `dist-extension/` 目录。
2. 点击工具栏 LinkVault 图标打开 popup → 右上角设置：
   - **服务地址** 默认 `http://127.0.0.1:41184`；**API Token** 粘贴 Joplin 剪藏服务 Token。
   - **摘要与标签来源**：内置 AI 摘要（经桌面插件 AI 桥，推荐）/ 自定义 API（OpenAI 兼容）/ 关闭 AI（降级为内容摘要）。
   - 默认收藏夹、popup 主题。
3. 在任意 http/https 页面点击主 CTA「一键保存智能书签」，或快捷键 **Alt+Shift+J**；辅助区六种经典剪藏按需使用。
4. 「进入 LinkVault 工作台」/ 保存完成页「查看笔记」经 AI 桥唤起桌面端。
5. 非 http/https 页面（新标签页、chrome://、本地文件、PDF 阅读器等）popup 会显示琥珀色「此页面无法剪藏」警告并禁用全部保存按钮；切换到普通网页后自动恢复。

扩展仅与 `127.0.0.1` 通信（REST 41184 / AI 桥 41185），不经过第三方服务器；AI 自定义模式的 Key 仅存于本机 `chrome.storage.local`。

## 数据契约（笔记格式）

```markdown
---
linkvault: true
url: "https://example.com/post"
title: "示例文章"
tags: ["ai","书签"]
archived: false
unread: true
starred: false
clip_mode: smart          # smart|simple|full-md|full-html|selected|screenshot|url
ai_summary: "120 字以内摘要"
snapshot: ":/资源id"       # 离线快照（HTML 或截图资源）
clipped_at: "2026-11-12T08:00:00.000Z"
---

> AI 摘要

**我的想法**：……

---

剪藏正文（Markdown/HTML 文本/选中内容）

[离线快照](:/资源id)
```

收藏夹 = `LinkVault` 根笔记本下的子笔记本；标签同时写入 frontmatter 与 Joplin 标签（双向同步）。`parseNote` 只把分隔线后的剪藏正文视为内容，摘要/想法/快照链接不计入。

## 测试

```bash
npm test             # 桌面 127 断言 + 扩展 58 断言
npm run test:desktop
npm run test:extension
```

- 桌面测试：mock Joplin API + 本地 fixture/AI 服务，Node 侧校验数据契约与桥接鉴权，再用 headless Chrome 跑真实 webview UI（添加/抽屉/批量/删除撤销/主题/列表），截图存 `test-artifacts/`。
- 扩展测试：mock Joplin REST（含 multipart 资源上传）+ mock AI 桥 + 真实 Chrome 加载 `dist-extension/`，覆盖七种保存模式、AI 三模式、明暗主题、未连接态与恢复。
- 需要本机 Chrome（默认路径 `C:/Program Files/Google/Chrome/Application/chrome.exe`，可在脚本顶部修改）。
- 注意：Chrome 137+ 品牌版已移除 `--load-extension`，测试改用 CDP `Extensions.loadUnpacked` 加载扩展，并去掉 puppeteer 默认的 `--disable-extensions`（否则扩展被禁用）。

## 开发说明

- `shared/lv.css` 为审核稿 v1.1 的视觉规范，两端共用；宿主（webview / popup）各自注入 reset，且 **reset 必须置于组件 CSS 之前**（同特异性下后者覆盖按钮/输入框样式）。
- 扩展注入页面的提取函数（`extract.ts`）必须自包含（`chrome.scripting.executeScript` 序列化执行，不能引用模块作用域）。
- MV3 service worker 空闲约 30s 会休眠，测试中通过消息唤醒后再操作。
- **`.jpl` 必须是无压缩 ustar TAR，不是 zip**（Joplin 3.x 用 tar 解包，zip 会静默安装失败）；manifest 用新 schema：`manifest_version: 1` / `app_min_version` / `author` / `platforms`（旧 `engines`/`authors` 已废弃）。构建脚本自带 tar 打包器，测试校验 ustar 魔数与条目。
- **`POST /resources` 的文件字段名必须是 `data`**：Joplin ClipperServer 用 formidable 解析后只读 `files.data`，用 `file` 等其他名字会 400「Resource cannot be created without a file」。扩展 mock REST 同样按此校验（缺 `data` 返回 400）。
- **插件沙箱不支持 `require("api")`**：Joplin 3.x 的 plugin_index.js 只注入全局 `joplin` 对象（自定义 require 仅支持 sqlite3/fs-extra/7zip-bin）。构建用 `desktop/src/api.ts` shim（`export default joplin` 全局引用 + 内联 SettingItemType 枚举）经 esbuild alias 替换 `api` 模块，与官方插件模板一致。
- **剪藏服务 Token 的设置键是 `api.token`**（`joplin.settings.globalValue("api.token")`）；`clipper.token` 不在 Joplin 设置注册表中，读取会抛 Unknown key。
- **`joplin.data.get` 的 `limit` 上限是 100**：超出抛 `Limit out of bond: <n>`（默认 100）。取全量必须用 `page` 分页循环（`data.ts` 的 `getAllPages`），不能一次性 `limit: 500/1000`。此错误曾导致面板 `init` 抛错、永远停在加载转圈（表现为"工具菜单打不开面板"）。桌面 mock 现已按真实 Joplin 校验 limit 上限并支持分页，>100 条回归断言防止截断。
- **`editors.setHtml` 传 HTML 片段而非完整文档**：Joplin 用 `contentElement.innerHTML = html` 注入到既有 iframe 文档（`UserWebviewIndex.js`），`<!doctype>/<html>/<body>` 会被剥离。用 `<div id="root">…</div>` 片段，内置加载占位。
- **内嵌工作台用 `joplin.views.editors`（Joplin ≥ 3.4.2），不用悬浮 panel**：`editors.register(id, {onActivationCheck, onSetup})`，`onActivationCheck({handle, noteId})` 仅对含 `<!-- linkvault-workbench:v1 -->` 标记的工作台笔记返回 true，普通笔记走原生编辑器、不被遮挡。程序化打开 = `openNote` 工作台笔记 + 延迟 250ms `showEditorPlugin`（显示状态持久化在 `plugins.shownEditorViewIds`，之后选中该笔记自动内嵌显示）。激活时经 `editors.postMessage(handle, {type:"refresh"})` 推送刷新，webview 用 `webviewApi.onMessage` 接收。旧悬浮 panel 会盖住正常笔记，已弃用。
- 测试与真机插件可共存：桌面测试设 `LV_BRIDGE_PORT=41199`，扩展测试用 `bridgePort: 41199` 设置项，避开真机插件占用的 41185。
- **扩展「保存到」必须读桌面真实分类**：`rest.ensureCollections` 返回 `{map, list}`，除 5 个默认收藏夹外还列出 LinkVault 根下所有自建笔记本（key 用 folderId），popup 主下拉与设置默认下拉都渲染 `list`，不再硬编码 `DEFAULT_COLLECTIONS`；否则桌面新建的分类（如「测试」）在扩展里选不到。
- **桌面工作台同样要纳入自建分类**：`data.ensureCollections` 在 5 个默认收藏夹之后追加 LinkVault 根下所有自建子笔记本（`key = folderId`），侧栏/添加/批量移动/计数随之生效；webview 的 `refresh` 推送改为重跑 `init`（同时重取分类与收藏），Joplin 侧新建笔记本后无需重开工作台即可同步。自建分类无 COLMETA 配色，侧栏圆点与移动菜单用 `?? "#6c69f5"` 兜底。
- **工作台只展示一键智能书签**：`listBookmarks` 仅收 `clip_mode === "smart"` 的笔记；扩展六种经典模式（官方功能）剪藏虽写入 LinkVault 收藏夹，仍只是普通 Joplin 笔记，不进入收藏页与计数。判定在列表层而非 `parseNote`，经典笔记的读取/移动等操作不受影响。
- **popup 预览与可剪藏判定共用同一 URL 来源**（`currentUrl = pageUrl || tabUrl`），且 init 原子地同时设置 pageUrl/tabUrl/title，避免「预览是 http 却报未检测到活动标签页」的不一致误报；`activeTab()` 在焦点窗口查询返回空时退回到所有窗口的活动标签并优先 http，减少多窗口/服务 worker 刚唤醒时的漏判。
- **Chrome 应用商店是 https 但禁止注入脚本**：`chrome.scripting.executeScript` 在 `chrome.google.com/webstore` / `chromewebstore.google.com` 抛 `The extensions gallery cannot be scripted.`。统一用 `shared/contract.clipBlockReason(url)` 判定（返回 null 才可剪藏），popup 横幅与 background 的 init/doSave/suggest 都据此拦截并给友好文案；doSave 的 extract 另加 try/catch 兜底，避免原始脚本报错冒泡到 popup。扩展测试用 `--host-resolver-rules` 把商店 host 映射到 127.0.0.1 制造即时连接拒绝：错误页的 `page.url()` 是 `chrome-error://`，但 `chrome.tabs` 仍报告商店地址，据此离线复现拦截路径（真实商店站在部分网络不可达，直接 goto 会超时或崩溃）。
