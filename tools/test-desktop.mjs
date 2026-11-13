import assert from "node:assert/strict";
import Module from "node:module";
import { createRequire } from "node:module";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const artifacts = path.join(root, "test-artifacts");
fs.mkdirSync(artifacts, { recursive: true });
process.env.LV_BRIDGE_PORT = "41199";

let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log("  ok " + label); };
const eq = (a, b, label) => { assert.deepEqual(a, b, label); passed++; console.log("  ok " + label); };
const section = (s) => console.log("\n== " + s);

// ---------- fixture HTTP server (page + cover + mock OpenAI) ----------
let fixturePort = 0;
const PAGE_HTML = `<!doctype html><html><head><meta charset="utf-8">
<title>LinkVault 测试文章</title>
<meta property="og:title" content="LinkVault 测试文章 · OG">
<meta name="description" content="这是一篇用于集成测试的示例文章描述。">
<meta property="og:image" content="COVER_URL">
</head><body><article>
<p>LinkVault 把网页保存为 Joplin 笔记，支持智能摘要与标签，这是第一段足够长的正文。</p>
<p>离线快照让内容在断网时依然可读，这是第二段足够长的正文内容，用于摘要抽取。</p>
</article></body></html>`;
const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
const aiCalls = [];
const fixture = http.createServer((req, res) => {
  if (req.url === "/article") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(PAGE_HTML.replace("COVER_URL", `http://127.0.0.1:${fixturePort}/cover.png`));
    return;
  }
  if (req.url === "/cover.png") {
    res.writeHead(200, { "Content-Type": "image/png" });
    res.end(PNG_1PX);
    return;
  }
  if (req.url === "/v1/chat/completions" && req.method === "POST") {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      aiCalls.push({ auth: req.headers.authorization, body: JSON.parse(body) });
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ summary: "这是 AI 生成的摘要。", tags: ["ai", "智能书签"] }) } }] }));
    });
    return;
  }
  res.writeHead(404); res.end("nf");
});
await new Promise((r) => fixture.listen(0, "127.0.0.1", r));
fixturePort = fixture.address().port;
const ARTICLE = `http://127.0.0.1:${fixturePort}/article`;

// ---------- in-memory Joplin mock ----------
function createMockJoplin() {
  const folders = new Map(), notes = new Map(), tags = new Map(), resources = new Map();
  const noteTags = new Map();
  let seq = 0;
  const nid = (p) => `${p}_${(++seq).toString(36).padStart(6, "0")}`;
  // 仿真 Joplin data API：limit 上限 100（超出抛 "Limit out of bond"），支持 page 分页
  const paginate = (arr, query = {}) => {
    const limit = query.limit === undefined ? 100 : query.limit;
    if (limit < 0 || limit > 100) throw new Error(`Limit out of bond: ${limit}`);
    const page = query.page || 1;
    const slice = arr.slice((page - 1) * limit, page * limit);
    return { items: slice, has_more: page * limit < arr.length };
  };
  const log = { registered: [], executed: [], external: [], editors: {}, toolbar: null, menu: null };
  const settingValues = {};
  const commandRegistry = new Map();
  let messageHandler = null;
  let activationCheck = null;
  let updateHandler = null;
  const pushed = [];
  let onStart = null;

  const linkedTags = (noteId) => [...(noteTags.get(noteId) ?? [])].map((tid) => tags.get(tid)).filter(Boolean);

  const joplin = {
    SettingItemType: { Int: 1, String: 2, Bool: 3, Array: 4, Object: 5 },
    plugins: { register: (p) => { onStart = p.onStart; } },
    settings: {
      registerSection: async () => {},
      registerSettings: async (defs) => { for (const [k, d] of Object.entries(defs)) if (!(k in settingValues)) settingValues[k] = d.value; },
      value: async (k) => settingValues[k],
      setValue: async (k, v) => { settingValues[k] = v; },
      globalValue: async (k) => (k === "api.token" ? "test-token-123" : null),
    },
    commands: {
      register: async (c) => { log.registered.push(c.name); commandRegistry.set(c.name, c); },
      execute: async (name, ...args) => {
        log.executed.push([name, ...args]);
        const c = commandRegistry.get(name);
        if (c?.execute) return c.execute(...args);
      },
    },
    views: {
      editors: {
        register: async (id, h) => {
          log.editors.registered = id;
          activationCheck = h.onActivationCheck;
          await h.onSetup("editor-handle");
        },
        setHtml: async (_h, html) => { log.editors.html = html; },
        addScript: async (_h, s) => { (log.editors.scripts ??= []).push(s); },
        onMessage: async (_h, cb) => { messageHandler = cb; },
        onUpdate: async (_h, cb) => { updateHandler = cb; },
        postMessage: async (_h, m) => { pushed.push(m); },
      },
      toolbarButtons: { create: async (...a) => { log.toolbar = a; } },
      menuItems: { create: async (...a) => { log.menu = a; } },
    },
    data: {
      get: async (p, query = {}) => {
        if (p[0] === "folders" && p.length === 1) return paginate([...folders.values()], query);
        if (p[0] === "folders" && p[2] === "notes") {
          return paginate([...notes.values()].filter((n) => n.parent_id === p[1]).map((n) => ({ id: n.id, parent_id: n.parent_id, title: n.title, body: n.body, updated_time: n.updated_time })), query);
        }
        if (p[0] === "notes" && p.length === 2) {
          const n = notes.get(p[1]);
          if (!n) throw new Error("note not found: " + p[1]);
          return { id: n.id, parent_id: n.parent_id, title: n.title, body: n.body, updated_time: n.updated_time };
        }
        if (p[0] === "notes" && p[2] === "tags") return paginate(linkedTags(p[1]), query);
        if (p[0] === "tags") return paginate([...tags.values()], query);
        if (p[0] === "resources" && p.length === 2) return resources.get(p[1]) ?? null;
        throw new Error("mock GET unsupported: " + JSON.stringify(p));
      },
      post: async (p, _q, body, files) => {
        if (p[0] === "folders") {
          const f = { id: nid("fld"), title: body.title, parent_id: body.parent_id ?? "" };
          folders.set(f.id, f); return f;
        }
        if (p[0] === "notes" && p.length === 1) {
          const n = { id: nid("note"), title: body.title, body: body.body, parent_id: body.parent_id, created_time: Date.now(), updated_time: Date.now() };
          notes.set(n.id, n); return n;
        }
        if (p[0] === "notes" && p[2] === "tags") {
          const set = noteTags.get(p[1]) ?? new Set();
          if (set.has(body.id)) throw new Error("already linked");
          set.add(body.id); noteTags.set(p[1], set); return {};
        }
        if (p[0] === "tags") {
          const t = { id: nid("tag"), title: body.title };
          tags.set(t.id, t); return t;
        }
        if (p[0] === "resources") {
          const buf = fs.readFileSync(files[0].path);
          const r = { id: nid("res"), title: body.title, mime: body.mime, size: buf.length, buf };
          resources.set(r.id, r); return { id: r.id, title: r.title, mime: r.mime, size: r.size };
        }
        throw new Error("mock POST unsupported: " + JSON.stringify(p));
      },
      put: async (p, _q, body) => {
        if (p[0] === "notes" && p.length === 2) {
          const n = notes.get(p[1]);
          if (!n) throw new Error("note not found");
          Object.assign(n, body, { updated_time: Date.now() });
          return n;
        }
        throw new Error("mock PUT unsupported: " + JSON.stringify(p));
      },
      delete: async (p) => {
        if (p[0] === "notes" && p.length === 2) { notes.delete(p[1]); noteTags.delete(p[1]); return {}; }
        if (p[0] === "notes" && p[2] === "tags" && p.length === 4) { noteTags.get(p[1])?.delete(p[3]); return {}; }
        throw new Error("mock DELETE unsupported: " + JSON.stringify(p));
      },
      resourcePath: async (id) => `/mock/resources/${id}`,
    },
  };
  return {
    joplin, log, settingValues, folders, notes, tags, resources, noteTags, linkedTags, pushed,
    start: () => onStart(),
    send: (msg) => messageHandler(msg),
    activation: (ev) => activationCheck({ handle: "editor-handle", ...ev }),
    triggerUpdate: () => updateHandler?.(),
  };
}

const mock = createMockJoplin();
globalThis.joplin = mock.joplin;
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === "electron") return { shell: { openExternal: async (u) => { mock.log.external.push(u); } } };
  return origLoad.apply(this, arguments);
};

// ---------- load plugin ----------
section("加载插件 dist/index.js");
require(path.join(dist, "index.js"));
await mock.start();
ok(mock.log.editors.registered === "linkvault-workbench", "内嵌编辑器已注册");
ok(mock.log.editors.html?.includes('id="root"'), "工作台片段 HTML 已注入");
ok(mock.log.editors.scripts?.includes("webview.js"), "webview.js 已挂载");
ok(mock.log.registered.includes("linkvaultOpen"), "命令 linkvaultOpen 已注册");
ok(mock.log.toolbar?.[2] === "noteToolbar", "笔记工具栏按钮已创建");
ok(mock.log.menu?.[2] === "tools", "工具菜单项已创建");
eq([...mock.folders.values()].filter((f) => !f.parent_id).map((f) => f.title), ["LinkVault"], "根笔记本 LinkVault 已创建");
eq(mock.folders.size, 6, "根 + 5 个收藏夹笔记本");

// ---------- workbench note & activation ----------
section("工作台笔记与激活判定（内嵌不遮挡）");
const wb = [...mock.notes.values()].find((n) => (n.body || "").includes("linkvault-workbench:v1"));
ok(!!wb && wb.title === "LinkVault 工作台", "工作台笔记自动创建");
eq(wb.parent_id, [...mock.folders.values()].find((f) => !f.parent_id).id, "工作台笔记位于根笔记本");
ok(await mock.activation({ noteId: wb.id }), "工作台笔记激活内嵌编辑器");
mock.notes.set("plain_note", { id: "plain_note", title: "普通笔记", body: "# 普通笔记\n\n非收藏内容", parent_id: wb.parent_id, created_time: Date.now(), updated_time: Date.now() });
ok(!(await mock.activation({ noteId: "plain_note" })), "普通笔记不激活内嵌编辑器（不遮挡正常笔记）");
ok(!(await mock.activation({ noteId: null })), "无选中笔记不激活");
ok(!(await mock.send({ type: "list" })).some((b) => b.id === wb.id), "工作台笔记不计入收藏列表");
await mock.joplin.commands.execute("linkvaultOpen");
await new Promise((r) => setTimeout(r, 400));
ok(mock.log.executed.some(([n, id]) => n === "openNote" && id === wb.id), "命令打开工作台笔记");
ok(mock.log.executed.some(([n]) => n === "showEditorPlugin"), "showEditorPlugin 显示内嵌视图");
mock.triggerUpdate();
eq(mock.pushed.at(-1), { type: "refresh" }, "onUpdate 向 webview 推送 refresh");

const send = mock.send;

// ---------- init / collections ----------
section("init 与收藏夹映射");
const init = await send({ type: "init" });
eq(init.collections.map((c) => c.key), ["inbox", "dev", "design", "research", "read"], "5 个收藏夹 key 正确");
eq(init.bookmarks, [], "初始收藏为空");
eq(init.settings, { theme: "dark", defaultCollection: "inbox", aiProvider: "off" }, "默认设置正确");
const colOf = (key) => init.collections.find((c) => c.key === key);

// ---------- fetchMeta ----------
section("fetchMeta 元数据抓取");
const meta = await send({ type: "fetchMeta", url: ARTICLE });
ok(meta.ok === true, "抓取成功");
eq(meta.title, "LinkVault 测试文章 · OG", "og:title 优先");
eq(meta.description, "这是一篇用于集成测试的示例文章描述。", "description 解析");
ok(meta.cover.endsWith("/cover.png"), "og:image 解析");
const badMeta = await send({ type: "fetchMeta", url: "http://127.0.0.1:1/nope" });
ok(badMeta.ok === false && !!badMeta.error, "不可达 URL 返回错误");

// ---------- add (smart) ----------
section("add 智能书签 + frontmatter 契约");
const b1 = await send({ type: "add", input: { url: ARTICLE, collectionId: colOf("inbox").id, tags: ["测试", "前端"], thoughts: "值得一读", unread: true, starred: false } });
ok(b1.id && b1.folderId === colOf("inbox").id, "笔记写入收件箱笔记本");
eq(b1.clip_mode, "smart", "clip_mode=smart");
ok(b1.ai_summary && b1.ai_summary.length > 0, "AI 关闭时生成抽取式摘要");
ok(b1.snapshot?.startsWith(":/"), "离线快照资源已附加");
eq(b1.thoughts, "值得一读", "我的想法往返一致");
ok(b1.content.includes("离线快照让内容在断网时依然可读"), "正文内容往返一致");
eq(b1.tags, ["测试", "前端"], "标签写入");
const note1 = mock.notes.get(b1.id);
ok(/^clip_mode: smart$/m.test(note1.body), "frontmatter 含 clip_mode");
ok(/^ai_summary: /m.test(note1.body), "frontmatter 含 ai_summary");
ok(/^snapshot: ":\/res_/m.test(note1.body), "frontmatter 含 snapshot");
ok(/^linkvault: true$/m.test(note1.body), "frontmatter 含 linkvault 标记");
ok(note1.body.includes("[离线快照](" + b1.snapshot + ")"), "正文含快照链接");
const res1 = mock.resources.get(b1.snapshot.slice(2));
ok(res1 && res1.mime === "text/html" && res1.buf.toString("utf8").includes("LinkVault 测试文章"), "快照资源为完整 HTML");
eq(mock.linkedTags(b1.id).map((t) => t.title).sort(), ["前端", "测试"], "Joplin 标签已关联");

// ---------- list / update ----------
section("list / update / 标签同步");
eq((await send({ type: "list" })).map((b) => b.id), [b1.id], "list 返回 1 条");
const b1u = await send({ type: "update", id: b1.id, patch: { starred: true, tags: ["测试", "收藏"], thoughts: "改过的想法" } });
ok(b1u.starred === true, "starred 更新");
eq(b1u.tags, ["测试", "收藏"], "标签更新");
eq(b1u.thoughts, "改过的想法", "想法更新");
eq(mock.linkedTags(b1.id).map((t) => t.title).sort(), ["收藏", "测试"], "旧标签解除关联、新标签关联");
ok(b1u.content.includes("离线快照让内容"), "重建正文不丢失剪藏内容");
ok(!b1u.content.includes("离线快照]("), "重建正文不混入快照链接");

// ---------- move / bulk tags / flags ----------
section("move / tags / flags 批量操作");
const moved = await send({ type: "move", ids: [b1.id], folderId: colOf("dev").id });
eq(moved[0].folderId, colOf("dev").id, "移动到技术开发");
const tagged = await send({ type: "tags", ids: [b1.id], names: ["批量"], mode: "add" });
ok(tagged[0].tags.includes("批量"), "批量加标签");
ok(mock.linkedTags(b1.id).some((t) => t.title === "批量"), "批量加标签同步 Joplin 关联");
const untagged = await send({ type: "tags", ids: [b1.id], names: ["批量"], mode: "remove" });
ok(!untagged[0].tags.includes("批量"), "批量减标签");
ok(!mock.linkedTags(b1.id).some((t) => t.title === "批量"), "批量减标签解除 Joplin 关联");
const flagged = await send({ type: "flags", ids: [b1.id], flags: { archived: true } });
ok(flagged[0].archived === true, "批量归档");

// ---------- refetch / open / settings ----------
section("refetch / openNote / openResource / openExternal / settings");
const refetched = await send({ type: "refetch", id: b1.id });
eq(refetched.title, "LinkVault 测试文章 · OG", "重新抓取元数据");
await send({ type: "openNote", id: b1.id });
await send({ type: "openResource", id: b1.snapshot.slice(2) });
await send({ type: "openExternal", url: ARTICLE });
ok(mock.log.executed.some(([n, id]) => n === "openNote" && id === b1.id), "openNote 命令执行");
ok(mock.log.executed.some(([n, id]) => n === "openItem" && id === b1.snapshot.slice(2)), "openItem 打开快照");
eq(mock.log.external, [ARTICLE], "electron.shell.openExternal 调用");
await send({ type: "settingsSet", key: "theme", value: "light" });
eq((await send({ type: "init" })).settings.theme, "light", "主题设置持久化");
const aiTest = await send({ type: "aiTest" });
eq(aiTest.kind, "extract", "aiTest（AI 关闭）返回抽取式结果");

// ---------- delete / restore ----------
section("delete / restore（撤销删除）");
const cached = (await send({ type: "list" }))[0];
eq(await send({ type: "delete", ids: [b1.id] }), [], "删除后列表为空");
ok(!mock.notes.has(b1.id), "笔记已从 Joplin 删除");
const restored = await send({ type: "restore", bookmark: cached });
ok(restored.id !== b1.id && restored.url === cached.url, "restore 重建笔记");
eq((await send({ type: "list" })).length, 1, "恢复后列表 1 条");

// ---------- AI bridge ----------
section("AI 桥 127.0.0.1:41199");
const ping = await (await fetch("http://127.0.0.1:41199/ping")).json();
ok(ping.ok === true && ping.service === "linkvault-bridge", "/ping 正常");
const noAuth = await fetch("http://127.0.0.1:41199/ai", { method: "POST", body: JSON.stringify({ title: "t", url: "u", text: "x" }) });
eq(noAuth.status, 401, "无 token 拒绝");
const withAuth = await (await fetch("http://127.0.0.1:41199/ai", { method: "POST", headers: { "X-LV-Token": "test-token-123", "Content-Type": "application/json" }, body: JSON.stringify({ title: "标题", url: ARTICLE, text: "第一句话。第二句话足够长一些。" }) })).json();
eq(withAuth.kind, "extract", "带 token 返回摘要（AI 关闭）");
const opt = await fetch("http://127.0.0.1:41199/ai", { method: "OPTIONS" });
eq(opt.status, 204, "CORS 预检 204");
eq(opt.headers.get("access-control-allow-origin"), "*", "CORS 允许扩展来源");
const panelRes = await fetch("http://127.0.0.1:41199/panel", { method: "POST", headers: { "X-LV-Token": "test-token-123" } });
eq(panelRes.status, 200, "桥 /panel 返回 ok");
await new Promise((r) => setTimeout(r, 400));
ok(mock.log.executed.filter(([n]) => n === "showEditorPlugin").length >= 2, "/panel 打开内嵌工作台");

// ---------- OpenAI-compatible provider ----------
section("OpenAI 兼容 AI 服务");
await send({ type: "settingsSet", key: "aiProvider", value: "openai" });
await send({ type: "settingsSet", key: "aiEndpoint", value: `http://127.0.0.1:${fixturePort}/v1` });
await send({ type: "settingsSet", key: "aiKey", value: "test-key" });
const b2 = await send({ type: "add", input: { url: ARTICLE, collectionId: colOf("design").id, tags: ["用户标签"], thoughts: "", unread: true, starred: false } });
eq(b2.ai_summary, "这是 AI 生成的摘要。", "AI 摘要写入");
ok(b2.tags.includes("ai") && b2.tags.includes("智能书签") && b2.tags.includes("用户标签"), "AI 标签与用户标签合并");
eq(aiCalls[0].auth, "Bearer test-key", "AI 请求携带 Bearer key");
const bridgeAi = await (await fetch("http://127.0.0.1:41199/ai", { method: "POST", headers: { "X-LV-Token": "test-token-123" }, body: JSON.stringify({ title: "t", url: "u", text: "正文内容足够长。" }) })).json();
eq(bridgeAi.kind, "ai", "桥接返回 AI 结果");
await send({ type: "settingsSet", key: "aiProvider", value: "off" });

// ---------- .jpl package ----------
section("LinkVault.jpl 包结构");
// Joplin 3.x 要求未压缩 tar；zip 会解包静默失败
function readTar(buf) {
  const out = new Map();
  let off = 0;
  while (off + 512 <= buf.length) {
    const name = buf.slice(off, off + 100).toString("utf8").replace(/\0+$/, "");
    if (!name) break;
    const size = parseInt(buf.slice(off + 124, off + 136).toString("latin1").replace(/\0/g, "").trim() || "0", 8);
    out.set(name, buf.slice(off + 512, off + 512 + size));
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return out;
}
const jplBuf = fs.readFileSync(path.join(root, "LinkVault.jpl"));
ok(jplBuf.slice(257, 263).toString("latin1") === "ustar\0", "jpl 为 ustar tar 格式");
const tar = readTar(jplBuf);
for (const f of ["manifest.json", "index.js", "webview.js", "icons/16.png", "icons/32.png", "icons/48.png", "icons/128.png"]) {
  ok(tar.has(f), "包含 " + f);
}
const manifest = JSON.parse(tar.get("manifest.json").toString("utf8"));
eq(manifest.id, "io.linkvault.desktop", "manifest id");
eq(manifest.manifest_version, 1, "manifest_version=1");
ok(!!manifest.app_min_version, "manifest 含 app_min_version");

// ---------- webview UI (headless Chrome) ----------
section("webview UI 集成（真实 dist/webview.js + mock API）");
// reset to a clean, predictable library: 2 bookmarks
await send({ type: "delete", ids: (await send({ type: "list" })).map((b) => b.id) });
const uA = await send({ type: "add", input: { url: ARTICLE, collectionId: colOf("inbox").id, tags: ["测试"], thoughts: "想法 A", unread: true, starred: false } });
const uB = await send({ type: "add", input: { url: ARTICLE, collectionId: colOf("read").id, tags: ["阅读"], thoughts: "", unread: false, starred: true } });
await send({ type: "update", id: uB.id, patch: { title: "设计系统参考" } });

const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--force-device-scale-factor=1"],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(String(e)));
  await page.exposeFunction("__lvPost", (m) => send(m));
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body><div id="root"></div>
<script>window.webviewApi={postMessage:(m)=>window.__lvPost(m),onMessage:(cb)=>{window.__lvOnMsg=cb;}};</script></body></html>`);
  await page.addScriptTag({ path: path.join(dist, "webview.js") });
  const wait = (fn, timeout = 10000, ...args) => page.waitForFunction(fn, { timeout, polling: 80 }, ...args);
  const text = (sel) => page.$eval(sel, (el) => el.textContent.trim());
  const clickText = (sel, t) => page.evaluate((s, tt) => {
    const el = [...document.querySelectorAll(s)].find((x) => x.textContent.includes(tt));
    if (!el) throw new Error("not found: " + s + " ~ " + tt);
    el.click();
  }, sel, t);
  const typeInto = async (sel, val) => { await page.click(sel); await page.type(sel, val); };

  await wait(() => document.querySelectorAll(".lv-side-item").length >= 7);
  ok((await text(".lv-ptitle h2")) === "全部收藏", "初始视图：全部收藏");
  await wait(() => document.querySelectorAll(".lv-card").length === 2);
  ok(true, "渲染 2 张收藏卡片");
  const sideTexts = await page.$$eval(".lv-side-item", (els) => els.map((e) => e.textContent));
  for (const name of ["收件箱", "技术开发", "设计灵感", "研究资料", "稍后阅读", "归档"]) {
    ok(sideTexts.some((t) => t.includes(name)), "侧栏收藏夹：" + name);
  }
  ok((await page.$eval(".lv-card-title", (e) => e.textContent)) === "设计系统参考", "卡片标题渲染");

  // add modal golden path
  await page.click(".lv-addbtn");
  await wait(() => !!document.querySelector('.lv-modal input[aria-label="网页链接"]'));
  await typeInto('.lv-modal input[aria-label="网页链接"]', ARTICLE);
  await page.click(".lv-urlrow button.lv-btn-primary");
  await wait(() => !!document.querySelector(".lv-fetch-preview"));
  ok((await page.$eval(".lv-modal .lv-field input.lv-input", (e) => e.value)) === "LinkVault 测试文章 · OG", "抓取后标题自动填充");
  await page.evaluate((val) => {
    const el = document.querySelector(".lv-modal select.lv-select");
    Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set.call(el, val);
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, colOf("dev").id);
  await typeInto('.lv-modal input[aria-label="添加标签"]', "界面");
  await page.keyboard.press("Enter");
  await page.evaluate(() => {
    const lab = [...document.querySelectorAll(".lv-modal label.lv-field")].find((l) => l.textContent.includes("我的想法"));
    lab.querySelector("textarea").focus();
  });
  await page.keyboard.type("UI 集成测试想法");
  await clickText(".lv-modal-acts button", "保存智能书签");
  await wait(() => document.querySelectorAll(".lv-card").length === 3);
  ok(true, "保存后卡片 3 张");
  await wait(() => [...document.querySelectorAll(".lv-toast-msg")].some((e) => e.textContent.includes("已收藏到「技术开发」")));
  ok(true, "保存成功 toast");
  const added = (await send({ type: "list" })).find((b) => b.thoughts === "UI 集成测试想法");
  ok(added && added.folderId === colOf("dev").id && added.tags.includes("界面"), "新收藏写入正确收藏夹与标签");

  // drawer
  await page.click(".lv-card");
  await wait(() => !!document.querySelector(".lv-drawer"));
  ok((await text(".lv-d-kicker")).includes("智能书签"), "抽屉显示剪藏模式");
  ok(!!(await page.$(".lv-ai-card")), "抽屉显示 AI 摘要卡片");
  ok((await page.$eval(".lv-note-area", (e) => e.value)).length > 0, "抽屉显示我的想法");
  ok(!!(await page.$(".lv-content-pre")), "抽屉显示剪藏内容");
  await page.click('.lv-drawer button[aria-label="关闭详情"]');
  await wait(() => !document.querySelector(".lv-drawer"));
  ok(true, "抽屉可关闭");

  // star + filter chip
  await page.click('.lv-card button[title="收藏"]');
  await wait(() => !!document.querySelector('.lv-card button[title="取消收藏"]'));
  ok(true, "卡片星标切换");
  await clickText(".lv-chip", "已收藏");
  await wait(() => document.querySelectorAll(".lv-card").length === 2);
  ok(true, "已收藏筛选 2 条");
  await clickText(".lv-chip", "全部");
  await wait(() => document.querySelectorAll(".lv-card").length === 3);

  // search
  await typeInto('input[aria-label="搜索收藏"]', "设计系统");
  await wait(() => document.querySelectorAll(".lv-card").length === 1);
  ok(true, "搜索过滤 1 条");
  await page.click('button[aria-label="清空搜索"]');
  await wait(() => document.querySelectorAll(".lv-card").length === 3);

  // bulk move
  await page.click(".lv-card .lv-check");
  await wait(() => !!document.querySelector(".lv-bulkbar"));
  ok((await text(".lv-bulk-n")).includes("已选 1 项"), "批量栏出现");
  await clickText(".lv-bulkbar button", "移动到");
  await wait(() => !!document.querySelector(".lv-move-menu"));
  await clickText(".lv-move-menu button", "收件箱");
  await wait(() => [...document.querySelectorAll(".lv-toast-msg")].some((e) => e.textContent.includes("已移动到「收件箱」")));
  ok(true, "批量移动成功");

  // delete + undo
  const before = await page.$$eval(".lv-card", (e) => e.length);
  await page.click('.lv-card button[title="删除"]');
  await wait((n) => document.querySelectorAll(".lv-card").length === n, 10000, before - 1);
  await wait(() => !!document.querySelector(".lv-toast-undo"));
  await page.click(".lv-toast-undo");
  await wait((n) => document.querySelectorAll(".lv-card").length === n, 10000, before);
  ok(true, "删除 + 撤销恢复");

  // theme toggle
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: path.join(artifacts, "desktop-ui-light.png"), fullPage: true, captureBeyondViewport: false });
  const themeBefore = await page.$eval(".lv-app", (e) => e.getAttribute("data-theme"));
  await page.click('button[aria-label="切换明暗主题"]');
  await wait((t) => document.querySelector(".lv-app").getAttribute("data-theme") !== t, 10000, themeBefore);
  const themeAfter = await page.$eval(".lv-app", (e) => e.getAttribute("data-theme"));
  ok(themeAfter !== themeBefore, "明暗主题切换");
  eq(mock.settingValues.theme, themeAfter, "主题写入插件设置");

  // list view
  await page.click('button[aria-label="列表视图"]');
  await wait(() => document.querySelectorAll(".lv-row").length === 3);
  ok(true, "列表视图渲染");
  await page.click('button[aria-label="网格视图"]');
  await wait(() => document.querySelectorAll(".lv-card").length === 3);

  // refresh push（插件激活/onUpdate → webview onMessage）
  await send({ type: "add", input: { url: ARTICLE, collectionId: colOf("inbox").id, tags: [], thoughts: "", unread: true, starred: false } });
  await page.evaluate(() => window.__lvOnMsg({ type: "refresh" }));
  await wait(() => document.querySelectorAll(".lv-card").length === 4);
  ok(true, "refresh 推送更新卡片列表");

  // 回归：Joplin 侧自建笔记本（如「测试」）必须同步到工作台侧栏、统计与添加/移动菜单
  const rootFolder = [...mock.folders.values()].find((f) => !f.parent_id);
  const customFolder = await mock.joplin.data.post(["folders"], null, { title: "测试", parent_id: rootFolder.id });
  const initCustom = await send({ type: "init" });
  const customCol = initCustom.collections.find((c) => c.name === "测试");
  ok(!!customCol && customCol.id === customFolder.id && customCol.key === customFolder.id, "init 纳入自建笔记本「测试」");
  await send({ type: "add", input: { url: ARTICLE, collectionId: customFolder.id, tags: ["自建"], thoughts: "", unread: true, starred: false } });
  await page.evaluate(() => window.__lvOnMsg({ type: "refresh" }));
  await wait(() => [...document.querySelectorAll(".lv-side-item")].some((e) => e.textContent.includes("测试")));
  ok(true, "refresh 后侧栏出现自建分类「测试」");
  await wait(() => document.querySelectorAll(".lv-card").length === 5);
  ok((await page.$eval(".lv-side-item .lv-side-count", (e) => e.textContent)) === "5", "全部收藏计数含自建分类书签");
  await clickText(".lv-side-item", "测试");
  await wait(() => document.querySelectorAll(".lv-card").length === 1);
  ok(true, "自建分类筛选出其书签");
  await clickText(".lv-side-item", "全部收藏");
  await wait(() => document.querySelectorAll(".lv-card").length === 5);
  await page.click(".lv-addbtn");
  await wait(() => !!document.querySelector('.lv-modal input[aria-label="网页链接"]'));
  await typeInto('.lv-modal input[aria-label="网页链接"]', ARTICLE);
  await page.click(".lv-urlrow button.lv-btn-primary");
  await wait(() => !!document.querySelector(".lv-modal select.lv-select"));
  ok(await page.$$eval(".lv-modal select.lv-select option", (els) => els.some((o) => o.textContent === "测试")), "添加对话框收藏夹含「测试」");
  await clickText(".lv-modal-acts button", "取消");
  await wait(() => !document.querySelector(".lv-modal"));
  await page.click(".lv-card .lv-check");
  await wait(() => !!document.querySelector(".lv-bulkbar"));
  await clickText(".lv-bulkbar button", "移动到");
  await wait(() => !!document.querySelector(".lv-move-menu"));
  ok(await page.$$eval(".lv-move-menu button", (els) => els.some((e) => e.textContent.includes("测试"))), "批量移动菜单含「测试」");
  await clickText(".lv-move-menu button", "测试");
  await wait(() => [...document.querySelectorAll(".lv-toast-msg")].some((e) => e.textContent.includes("已移动到「测试」")));
  ok(true, "批量移动到自建分类成功");

  // screenshot
  await new Promise((r) => setTimeout(r, 700));
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {})));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
  await page.screenshot({ path: path.join(artifacts, "desktop-ui.png"), fullPage: true, captureBeyondViewport: false });
  ok(fs.existsSync(path.join(artifacts, "desktop-ui.png")), "UI 截图已保存 test-artifacts/desktop-ui.png");
  eq(pageErrors, [], "页面无 JS 错误");
} finally {
  await browser.close();
}

// 回归：经典模式（官方功能）剪藏不进入工作台，仅一键智能书签展示
section("工作台仅显示智能书签");
{
  const inbox = [...mock.folders.values()].find((f) => f.title === "收件箱");
  const classic = await mock.joplin.data.post(["notes"], null, {
    title: "官方模式剪藏",
    parent_id: inbox.id,
    body: '---\nlinkvault: true\nurl: "https://example.com/classic"\ntitle: "官方模式剪藏"\nclip_mode: full-md\nclipped_at: "2026-11-12T00:00:00.000Z"\n---\n\n经典剪藏正文',
  });
  const listed = await send({ type: "list" });
  ok(!listed.some((b) => b.id === classic.id), "经典模式剪藏不计入工作台列表");
  ok(listed.length > 0 && listed.every((b) => b.clip_mode === "smart"), "列表仅含智能书签");
  const initX = await send({ type: "init" });
  ok(!initX.bookmarks.some((b) => b.id === classic.id), "init 同样排除经典剪藏");
  ok(mock.notes.has(classic.id), "经典剪藏仍保留为普通 Joplin 笔记");
  await mock.joplin.data.delete(["notes", classic.id]);
}

// 回归：Joplin data API 单页上限 100，>100 条收藏必须分页取全量（而非截断或抛 Limit out of bond）
section("分页取全量（>100 条）");
{
  const seedNote = [...mock.notes.values()].find((n) => (n.body || "").includes("linkvault: true"));
  ok(!!seedNote, "存在可作为种子的有效书签笔记");
  const colFolder = [...mock.folders.values()].find((f) => f.parent_id);
  const before = (await send({ type: "list" })).length;
  const SEED = 120;
  for (let i = 0; i < SEED; i++) {
    const id = `pag_note_${i}`;
    mock.notes.set(id, { id, title: seedNote.title, body: seedNote.body, parent_id: colFolder.id, created_time: Date.now(), updated_time: Date.now() });
  }
  const listed = await send({ type: "list" });
  eq(listed.length, before + SEED, `分页返回全部 ${before + SEED} 条（含 ${SEED} 条种子，未截断）`);
  for (let i = 0; i < SEED; i++) mock.notes.delete(`pag_note_${i}`);
}

fixture.close();
console.log(`\nDESKTOP_TEST_OK ${passed} assertions`);
process.exit(0);