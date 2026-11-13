import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const distExt = path.join(root, "dist-extension");
const artifacts = path.join(root, "test-artifacts");
fs.mkdirSync(artifacts, { recursive: true });

let passed = 0;
const ok = (cond, label) => { assert.ok(cond, label); passed++; console.log("  ok " + label); };
const eq = (a, b, label) => { assert.deepEqual(a, b, label); passed++; console.log("  ok " + label); };
const section = (s) => console.log("\n== " + s);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TOKEN = "ext-token";

// ---------- mock Joplin REST ----------
const folders = new Map(), notes = new Map(), tags = new Map(), resources = new Map();
const noteTags = new Map();
let seq = 0;
const nid = (p) => `${p}_${(++seq).toString(36).padStart(6, "0")}`;
const restLog = [];

function parseMultipart(buf, contentType) {
  const m = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType ?? "");
  if (!m) return [];
  const boundary = "--" + (m[1] ?? m[2]);
  const parts = [];
  let start = buf.indexOf(boundary);
  while (start !== -1) {
    const next = buf.indexOf(boundary, start + boundary.length);
    if (next === -1) break;
    const part = buf.slice(start + boundary.length, next);
    const sep = part.indexOf("\r\n\r\n");
    if (sep !== -1) {
      const headers = part.slice(0, sep).toString();
      const body = part.slice(sep + 4, Math.max(sep + 4, part.length - 2));
      parts.push({ name: /name="([^"]+)"/.exec(headers)?.[1] ?? "", body });
    }
    start = next;
  }
  return parts;
}

const rest = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const send = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(obj)); };
  if (url.searchParams.get("token") !== TOKEN) return send(401, { error: "bad token" });
  const p = url.pathname.split("/").filter(Boolean);
  restLog.push([req.method, url.pathname]);
  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    const buf = Buffer.concat(chunks);
    const isMultipart = (req.headers["content-type"] ?? "").includes("multipart");
    const body = isMultipart ? null : buf.length ? JSON.parse(buf.toString()) : null;
    if (req.method === "GET" && p[0] === "folders" && p.length === 1) return send(200, { items: [...folders.values()], has_more: false });
    if (req.method === "POST" && p[0] === "folders") {
      const f = { id: nid("fld"), title: body.title, parent_id: body.parent_id ?? "" };
      folders.set(f.id, f); return send(200, f);
    }
    if (req.method === "GET" && p[0] === "folders" && p[2] === "notes") {
      return send(200, { items: [...notes.values()].filter((n) => n.parent_id === p[1]), has_more: false });
    }
    if (req.method === "POST" && p[0] === "notes" && p.length === 1) {
      const n = { id: nid("note"), title: body.title, body: body.body, parent_id: body.parent_id, updated_time: Date.now() };
      notes.set(n.id, n); return send(200, n);
    }
    if (req.method === "GET" && p[0] === "tags") return send(200, { items: [...tags.values()], has_more: false });
    if (req.method === "POST" && p[0] === "tags") {
      const t = { id: nid("tag"), title: body.title };
      tags.set(t.id, t); return send(200, t);
    }
    if (req.method === "POST" && p[0] === "notes" && p[2] === "tags") {
      const set = noteTags.get(p[1]) ?? new Set();
      set.add(body.id); noteTags.set(p[1], set); return send(200, {});
    }
    if (req.method === "POST" && p[0] === "resources") {
      const parts = parseMultipart(buf, req.headers["content-type"]);
      const props = JSON.parse(parts.find((x) => x.name === "props")?.body.toString() ?? "{}");
      const file = parts.find((x) => x.name === "data");
      if (!file) return send(400, { error: "Resource cannot be created without a file" });
      const r = { id: nid("res"), title: props.title, mime: props.mime, size: file.body.length, buf: file.body };
      resources.set(r.id, r); return send(200, { id: r.id, title: r.title, mime: r.mime, size: r.size });
    }
    send(404, { error: "nf" });
  });
});
await new Promise((r) => rest.listen(0, "127.0.0.1", r));
const REST_URL = `http://127.0.0.1:${rest.address().port}`;

// ---------- mock AI bridge (41199, 避开真机插件的 41185) ----------
const bridgeLog = [];
const bridge = http.createServer((req, res) => {
  const send = (code, obj) => { res.writeHead(code, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }); res.end(JSON.stringify(obj)); };
  if (req.method === "OPTIONS") { res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, X-LV-Token", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" }); return res.end(); }
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.headers["x-lv-token"] !== TOKEN) return send(401, { error: "unauthorized" });
    bridgeLog.push([req.url, body]);
    if (req.url === "/ai") return send(200, { summary: "桥接 AI 摘要。", tags: ["桥接", "ai"], kind: "ai" });
    if (req.url === "/open" || req.url === "/panel") return send(200, { ok: true });
    send(404, {});
  });
});
await new Promise((r) => bridge.listen(41199, "127.0.0.1", r));

// ---------- fixture page ----------
const ARTICLE_HTML = `<!doctype html><html><head><meta charset="utf-8"><title>扩展测试文章</title>
<meta property="og:title" content="扩展测试文章 · OG">
<meta name="description" content="用于扩展端到端测试的描述。">
</head><body>
<nav>导航噪声</nav>
<article>
<h1>扩展测试文章</h1>
<p>第一段：LinkVault 通过本地 REST API 将网页写入 Joplin 笔记，支持智能书签与六种经典剪藏模式。</p>
<h2>二级标题</h2>
<p>第二段：离线快照让内容在断网时依然可读，Markdown 转换保留代码块与列表。</p>
<pre>const a = 1;</pre>
<ul><li>列表项一</li><li>列表项二</li></ul>
<p>选中目标段落：这段文字将用于选中内容剪藏的断言。</p>
</article>
<footer>页脚噪声</footer>
</body></html>`;
const fixture = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(ARTICLE_HTML);
});
await new Promise((r) => fixture.listen(0, "127.0.0.1", r));
const ARTICLE = `http://127.0.0.1:${fixture.address().port}/article`;

// ---------- launch Chrome with extension ----------
// Chrome 137+ 品牌版移除了 --load-extension，改用 CDP Extensions.loadUnpacked；
// 必须去掉 puppeteer 默认的 --disable-extensions，否则 CDP 加载的扩展会被禁用。
section("加载扩展 dist-extension");
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
  ignoreDefaultArgs: ["--disable-extensions"],
  args: ["--no-sandbox", "--disable-dev-shm-usage", "--force-device-scale-factor=1", "--host-resolver-rules=MAP chromewebstore.google.com 127.0.0.1, MAP chrome.google.com 127.0.0.1"],
});
const cdp = await browser.target().createCDPSession();
const { id: extId } = await cdp.send("Extensions.loadUnpacked", { path: distExt });
const swTarget = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"), { timeout: 30000 });
ok(swTarget.url().includes(extId), "MV3 service worker 已启动");
// SW 刚出现时执行上下文可能未就绪（chrome is not defined），或已被空闲回收；重试并重新附着
let sw = await swTarget.worker();
for (let i = 0; ; i++) {
  try {
    await sw.evaluate((settings) => chrome.storage.local.set({ settings }), {
      restUrl: REST_URL, token: TOKEN, aiMode: "builtin", aiEndpoint: "", aiKey: "", aiModel: "gpt-4o-mini", theme: "light", defaultCollection: "inbox", bridgePort: 41199,
    });
    break;
  } catch (e) {
    if (i >= 6) throw e;
    await sleep(500);
    sw = await (await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().endsWith("background.js"), { timeout: 15000 })).worker();
  }
}
ok(true, "扩展设置写入 storage");

const article = await browser.newPage();
await article.setViewport({ width: 1280, height: 800 });
await article.goto(ARTICLE);
const popup = await browser.newPage();
await popup.setViewport({ width: 400, height: 600 });
const popupErrors = [];
popup.on("pageerror", (e) => popupErrors.push(String(e)));
await popup.goto(`chrome-extension://${extId}/popup.html`);
await article.bringToFront();

const wait = (page, fn, timeout = 20000, ...args) => page.waitForFunction(fn, { timeout, polling: 100 }, ...args);
// headless + CDP 加载的扩展页面里 puppeteer 的 mouse.click 会挂起，统一用 DOM click
const clickSel = (page, sel) => page.evaluate((s) => {
  const el = document.querySelector(s);
  if (!el) throw new Error("not found: " + s);
  el.click();
}, sel);
const clickText = (page, sel, t) => page.evaluate((s, tt) => {
  const el = [...document.querySelectorAll(s)].find((x) => x.textContent.includes(tt));
  if (!el) throw new Error("not found: " + s + " ~ " + tt);
  el.click();
}, sel, t);
const lastNote = () => [...notes.values()].at(-1);
const continueClip = async () => { await clickText(popup, ".lv-done2-acts button", "继续剪藏"); await wait(popup, () => !!document.querySelector(".lv-cta")); };

// ---------- popup init ----------
section("popup 初始化与连接");
await wait(popup, () => !!document.querySelector(".lv-pu-conn"));
ok((await popup.$eval(".lv-pu-conn", (e) => e.textContent)).includes("已连接 Joplin 桌面端"), "popup 显示已连接");
ok((await popup.$eval(".lv-pu-ptitle", (e) => e.textContent)) === "扩展测试文章 · OG", "popup 预览当前页标题");
ok(!(await popup.$$eval(".lv-banner", (els) => els.some((e) => e.textContent.includes("此页面无法剪藏")))), "正常 http 页面不显示不可剪藏警告");
await wait(popup, () => !!document.querySelector(".lv-ai-row"));
ok(true, "AI 建议标签行出现（builtin 桥接）");
await popup.screenshot({ path: path.join(artifacts, "popup-light.png") });

// ---------- smart save ----------
section("一键保存智能书签");
await clickSel(popup, ".lv-cta");
await wait(popup, () => !!document.querySelector(".lv-done2"));
ok((await popup.$eval(".lv-done2>b", (e) => e.textContent)).includes("收件箱"), "智能书签保存到收件箱");
ok((await popup.$eval(".lv-ai-card p", (e) => e.textContent)) === "桥接 AI 摘要。", "done 视图显示桥接 AI 摘要");
let n = lastNote();
ok(/^clip_mode: smart$/m.test(n.body), "frontmatter clip_mode=smart");
ok(n.body.includes("桥接 AI 摘要。"), "ai_summary 写入笔记");
ok(/^snapshot: ":\/res_/m.test(n.body), "snapshot 资源写入");
const smartRes = resources.get(/^snapshot: ":\/([^"]+)"/m.exec(n.body)[1]);
ok(smartRes?.mime === "text/html" && smartRes.buf.toString().includes("扩展测试文章"), "离线快照为完整 HTML");
ok([...(noteTags.get(n.id) ?? [])].map((t) => tags.get(t).title).includes("桥接"), "AI 标签同步为 Joplin 标签");
ok(n.parent_id === [...folders.values()].find((f) => f.title === "收件箱").id, "收藏夹映射笔记本");

// ---------- open note via bridge ----------
await clickText(popup, ".lv-done2-acts button", "查看笔记");
await sleep(400);
ok(bridgeLog.some(([u, b]) => u === "/open" && JSON.parse(b).id === n.id), "查看笔记经桥 /open 打开");
await continueClip();

// ---------- selected ----------
section("选中内容剪藏");
await article.evaluate(() => {
  const p = [...document.querySelectorAll("article p")].find((x) => x.textContent.includes("选中目标段落"));
  const r = document.createRange();
  r.selectNodeContents(p);
  const sel = getSelection();
  sel.removeAllRanges();
  sel.addRange(r);
});
await clickText(popup, ".lv-clip", "选中内容");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(/^clip_mode: selected$/m.test(n.body), "clip_mode=selected");
ok(n.body.includes("选中目标段落"), "选中文字写入正文");
await continueClip();

// ---------- simple ----------
section("简易正文剪藏");
await clickText(popup, ".lv-clip", "简易正文");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(/^clip_mode: simple$/m.test(n.body), "clip_mode=simple");
ok(n.body.includes("第一段：") && !n.body.includes("导航噪声"), "readability 去除导航噪声");
await continueClip();

// ---------- full markdown ----------
section("完整网页 Markdown 剪藏");
await clickText(popup, ".lv-clip", "完整网页 · Markdown");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(/^clip_mode: full-md$/m.test(n.body), "clip_mode=full-md");
ok(n.body.includes("## 二级标题") && n.body.includes("```") && n.body.includes("- 列表项一"), "Markdown 保留标题/代码块/列表");
await continueClip();

// ---------- full html ----------
section("完整网页 HTML 剪藏");
await clickText(popup, ".lv-clip", "完整网页 · HTML");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(/^clip_mode: full-html$/m.test(n.body), "clip_mode=full-html");
ok(n.body.includes("[离线快照](:/res_"), "HTML 快照资源链接");
await continueClip();

// ---------- url only ----------
section("仅存网址剪藏");
await clickText(popup, ".lv-clip", "仅存网址");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(/^clip_mode: url$/m.test(n.body), "clip_mode=url");
ok(!n.body.replace(/^---\n[\s\S]*?\n---\n?/, "").includes("\n---\n"), "仅元数据无剪藏正文");
await continueClip();

// ---------- screenshot region ----------
section("框选截图剪藏");
await clickText(popup, ".lv-clip", "框选截图");
await wait(article, () => [...document.querySelectorAll("div")].some((d) => d.textContent === "拖拽框选截图区域 · Esc 取消"));
ok(true, "框选覆盖层注入页面");
await article.mouse.move(200, 200);
await article.mouse.down();
await article.mouse.move(640, 520, { steps: 10 });
await article.mouse.up();
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(/^clip_mode: screenshot$/m.test(n.body), "clip_mode=screenshot");
ok(n.body.includes("![框选截图](:/res_"), "截图以图片资源嵌入");
const shotRes = resources.get(/!\[框选截图\]\(:\/([^)]+)\)/.exec(n.body)[1]);
ok(shotRes?.mime === "image/png" && shotRes.size > 1000, "PNG 资源已上传");
ok((await popup.$eval(".lv-done2-meta", (e) => e.textContent)).includes("440 × 320"), "done 视图显示截图尺寸");
await continueClip();

// ---------- settings: theme + AI off ----------
section("设置：主题与 AI 开关");
await clickSel(popup, 'button[aria-label="扩展设置"]');
await wait(popup, () => !!document.querySelector(".lv-set-body"));
await clickText(popup, ".lv-set-row .lv-seg button", "深色");
await wait(popup, () => document.querySelector(".lv-app").getAttribute("data-theme") === "dark");
ok(true, "popup 切换深色");
await wait(popup, () => getComputedStyle(document.querySelector(".lv-input")).backgroundColor === "rgb(21, 27, 43)");
await popup.screenshot({ path: path.join(artifacts, "popup-dark.png") });
await popup.evaluate(() => {
  const el = document.querySelector(".lv-set-body select.lv-select");
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set.call(el, "off");
  el.dispatchEvent(new Event("change", { bubbles: true }));
});
await sleep(300);
await clickSel(popup, 'button[aria-label="返回"]');
await wait(popup, () => !!document.querySelector(".lv-cta"));
await clickSel(popup, ".lv-cta");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(!n.body.includes("桥接 AI 摘要。"), "AI 关闭后不再调用桥接");
ok(/^ai_summary: /m.test(n.body), "AI 关闭仍生成内容摘要");
ok((await popup.$eval(".lv-ai-card-h", (e) => e.textContent)).includes("内容摘要"), "done 视图标注内容摘要");
await continueClip();

// ---------- disconnected ----------
section("未连接状态");
const getSw = async () => {
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: "ping" }).catch(() => {}));
  const t = await browser.waitForTarget((x) => x.type() === "service_worker" && x.url().endsWith("background.js"), { timeout: 15000 });
  return t.worker();
};
await (await getSw()).evaluate((url) => chrome.storage.local.get("settings").then((o) => chrome.storage.local.set({ settings: { ...o.settings, restUrl: url } })), "http://127.0.0.1:9");
await popup.reload();
await article.bringToFront();
await wait(popup, () => [...document.querySelectorAll(".lv-banner")].some((b) => b.textContent.includes("无法写入 Joplin")));
ok(true, "未连接警告横幅");
ok(await popup.$eval(".lv-cta", (e) => e.disabled), "未连接时主 CTA 禁用");
await popup.screenshot({ path: path.join(artifacts, "popup-disconnected.png") });
await (await getSw()).evaluate((url) => chrome.storage.local.get("settings").then((o) => chrome.storage.local.set({ settings: { ...o.settings, restUrl: url } })), REST_URL);
await popup.reload();
await article.bringToFront();
await wait(popup, () => (document.querySelector(".lv-pu-conn")?.textContent ?? "").includes("已连接"));
ok(true, "恢复连接");

// ---------- non-http page ----------
section("不可剪藏页面（about:blank）");
const blank = await browser.newPage();
await blank.goto("about:blank");
await blank.bringToFront();
await popup.reload();
await wait(popup, () => [...document.querySelectorAll(".lv-banner")].some((b) => b.textContent.includes("此页面无法剪藏")));
ok(true, "非 http 页面显示不可剪藏警告横幅");
ok((await popup.$eval(".lv-banner.warn span", (e) => e.textContent)).includes("about"), "警告横幅标明当前页面类型 about");
ok(await popup.$eval(".lv-cta", (e) => e.disabled), "非 http 页面主 CTA 禁用");
ok(await popup.$$eval(".lv-clip", (els) => els.length === 6 && els.every((e) => e.disabled)), "非 http 页面六种经典剪藏按钮全部禁用");
ok((await popup.$eval(".lv-pu-ptitle", (e) => e.textContent)) === "不支持的页面", "预览标题显示不支持的页面");
ok(!/^https?:/.test(await popup.$eval(".lv-pu-dom", (e) => e.textContent)), "不可剪藏时预览网址与警告一致（非 http）");
const saveErr = await popup.evaluate(() => chrome.runtime.sendMessage({ type: "save", mode: "smart", form: {} }));
ok(!saveErr.ok && saveErr.error.includes("about"), "后台保存拦截非 http 页面并报页面类型");
await popup.screenshot({ path: path.join(artifacts, "popup-unclippable.png") });
await blank.close();
await article.bringToFront();
await popup.reload();
await wait(popup, () => {
  const c = document.querySelector(".lv-cta");
  return !!c && !c.disabled && ![...document.querySelectorAll(".lv-banner")].some((b) => b.textContent.includes("此页面无法剪藏"));
});
ok(true, "切回正常网页后警告消失且保存恢复可用");

// ---------- Chrome Web Store (https but not scriptable) ----------
section("Chrome 应用商店页（https 但禁止脚本）");
const store = await browser.newPage();
// 商店 host 已被 --host-resolver-rules 映射到 127.0.0.1（无服务 → 立即拒绝）。
// 错误页的 page.url() 是 chrome-error://，但 chrome.tabs 仍报告商店地址（popup/后台据此判定），
// 不加载真实 gallery，离线可重复。
await store.goto("https://chromewebstore.google.com/", { waitUntil: "domcontentloaded", timeout: 15000 }).catch(() => {});
await sleep(300);
await store.bringToFront();
await popup.reload();
await wait(popup, () => [...document.querySelectorAll(".lv-banner")].some((b) => b.textContent.includes("此页面无法剪藏")));
ok((await popup.$eval(".lv-banner.warn span", (e) => e.textContent)).includes("应用商店"), "应用商店页显示友好不可剪藏原因");
ok(await popup.$eval(".lv-cta", (e) => e.disabled), "应用商店页主 CTA 禁用");
const storeErr = await popup.evaluate(() => chrome.runtime.sendMessage({ type: "save", mode: "smart", form: {} }));
ok(!storeErr.ok && storeErr.error.includes("应用商店"), "后台拦截应用商店页并返回友好原因");
ok(!/gallery/i.test(storeErr.error ?? ""), "不再返回 extensions gallery 原始脚本报错");
await store.close();
await article.bringToFront();
await popup.reload();
await wait(popup, () => { const c = document.querySelector(".lv-cta"); return !!c && !c.disabled; });
ok(true, "离开应用商店后恢复可剪藏");

// ---------- custom collection sync ----------
section("自定义收藏夹同步到「保存到」");
const rootFolder = [...folders.values()].find((f) => f.title === "LinkVault" && !f.parent_id);
ok(!!rootFolder, "mock 中存在 LinkVault 根笔记本");
const customFolder = await (await fetch(`${REST_URL}/folders?token=${TOKEN}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title: "测试", parent_id: rootFolder.id }) })).json();
await popup.reload();
await article.bringToFront();
await wait(popup, () => !!document.querySelector("#lv-pu-col"));
const colOpts = await popup.$$eval("#lv-pu-col option", (els) => els.map((e) => ({ v: e.value, t: e.textContent })));
ok(colOpts.some((o) => o.t === "测试"), "「保存到」下拉包含桌面自定义收藏夹「测试」");
ok(colOpts.some((o) => o.t === "收件箱"), "「保存到」下拉保留默认收藏夹");
await clickSel(popup, 'button[aria-label="扩展设置"]');
await wait(popup, () => !!document.querySelector(".lv-set-body"));
const setOpts = await popup.$$eval(".lv-set-body select.lv-select", (els) => els.map((e) => [...e.options].map((o) => o.textContent)));
ok(setOpts.some((opts) => opts.includes("测试")), "设置默认收藏夹下拉包含自定义收藏夹");
await clickSel(popup, 'button[aria-label="返回"]');
await wait(popup, () => !!document.querySelector("#lv-pu-col"));
const customKey = colOpts.find((o) => o.t === "测试").v;
await popup.evaluate((k) => {
  const el = document.querySelector("#lv-pu-col");
  Object.getOwnPropertyDescriptor(window.HTMLSelectElement.prototype, "value").set.call(el, k);
  el.dispatchEvent(new Event("change", { bubbles: true }));
}, customKey);
await clickText(popup, ".lv-clip", "仅存网址");
await wait(popup, () => !!document.querySelector(".lv-done2"));
n = lastNote();
ok(n.parent_id === customFolder.id, "选择自定义收藏夹后笔记写入对应笔记本");
ok((await popup.$eval(".lv-done2>b", (e) => e.textContent)).includes("测试"), "done 视图显示自定义收藏夹名");
await continueClip();

eq(popupErrors, [], "popup 无 JS 错误");
ok(notes.size >= 8, `共写入 ${notes.size} 条笔记（7 种模式 + AI 关闭复测）`);

await browser.close();
rest.close(); bridge.close(); fixture.close();
console.log(`\nEXT_TEST_OK ${passed} assertions`);
process.exit(0);