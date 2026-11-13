import { AiResult } from "shared/ai";
import { Bookmark, BookmarkMeta, BRIDGE_PORT, ClipMode, buildNoteBody, clipBlockReason, domainOf, isClippableUrl, parseNote } from "shared/contract";
import { resolveAi } from "./ai";
import { ExtractMode, PagePayload, Region, extractPage, selectRegion } from "./extract";
import { RestConfig, attachTags, createNote, ensureCollections, ping, recentBookmarks, uploadResource } from "./rest";

export interface ExtSettings {
  restUrl: string;
  token: string;
  aiMode: "builtin" | "custom" | "off";
  aiEndpoint: string;
  aiKey: string;
  aiModel: string;
  theme: "light" | "dark";
  defaultCollection: string;
  bridgePort: number;
}

export const EXT_DEFAULTS: ExtSettings = {
  restUrl: "http://127.0.0.1:41184",
  token: "",
  aiMode: "builtin",
  aiEndpoint: "",
  aiKey: "",
  aiModel: "gpt-4o-mini",
  theme: "light",
  defaultCollection: "inbox",
  bridgePort: BRIDGE_PORT,
};

export interface SaveForm {
  title: string;
  collectionKey: string;
  tags: string[];
  thoughts: string;
  readLater: boolean;
  star: boolean;
}

export interface SaveResult {
  ok: boolean;
  error?: string;
  cancelled?: boolean;
  bookmark?: Bookmark;
  summary?: string;
  aiKind?: "ai" | "extract";
  snapshotInfo?: string;
  steps?: string[];
}

const MODE_TO_CLIP: Record<string, ClipMode> = {
  smart: "smart",
  simple: "simple",
  fullmd: "full-md",
  full: "full-html",
  selected: "selected",
  shot: "screenshot",
  url: "url",
};

const MODE_TO_EXTRACT: Record<string, ExtractMode> = {
  smart: "smart",
  simple: "simple",
  fullmd: "full-md",
  full: "full-html",
  selected: "selected",
  shot: "url",
  url: "url",
};

function stepsFor(mode: string, aiMode: string): string[] {
  switch (mode) {
    case "smart": {
      const s = ["抓取页面内容", "AI 生成摘要与标签", "生成离线快照", "写入 Joplin 笔记"];
      return aiMode === "off" ? s.filter((x) => !x.startsWith("AI")) : s;
    }
    case "simple": return ["提取正文", "写入 Joplin 笔记"];
    case "fullmd": return ["抓取完整页面", "转换为 Markdown", "写入 Joplin 笔记"];
    case "full": return ["抓取完整页面", "打包页面资源", "写入 Joplin 笔记"];
    case "selected": return ["读取选中内容", "写入 Joplin 笔记"];
    case "shot": return ["捕获框选区域", "写入 Joplin 笔记"];
    default: return ["解析页面元数据", "创建收藏笔记"];
  }
}

async function getSettings(): Promise<ExtSettings> {
  const o = await chrome.storage.local.get("settings");
  return { ...EXT_DEFAULTS, ...(o.settings ?? {}) };
}

async function patchSettings(patch: Partial<ExtSettings>): Promise<ExtSettings> {
  const next = { ...(await getSettings()), ...patch };
  await chrome.storage.local.set({ settings: next });
  return next;
}

const rest = (s: ExtSettings): RestConfig => ({ restUrl: s.restUrl, token: s.token });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function emit(step: number, steps: string[]) {
  chrome.runtime.sendMessage({ type: "progress", step, steps }).catch(() => {});
}

function badge(text: string, color: string) {
  chrome.action.setBadgeText({ text });
  chrome.action.setBadgeBackgroundColor({ color });
  if (text) setTimeout(() => chrome.action.setBadgeText({ text: "" }), 3000);
}

async function activeTab(): Promise<chrome.tabs.Tab | null> {
  const isHttp = (t: chrome.tabs.Tab) => /^https?:/i.test(t.url ?? "");
  let tabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!tabs.length) tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  // 焦点窗口查询偶尔返回空（多窗口/服务 worker 刚唤醒），退回到所有窗口的活动标签
  if (!tabs.length) tabs = await chrome.tabs.query({ active: true });
  return tabs.find(isHttp) ?? tabs[0] ?? null;
}

async function runInPage<T>(tabId: number, func: (...args: never[]) => T, ...args: unknown[]): Promise<T | null> {
  const [r] = await chrome.scripting.executeScript({ target: { tabId }, func: func as (...a: unknown[]) => T, args });
  return (r?.result as T) ?? null;
}

async function bridgePost(s: ExtSettings, path: string, body: unknown): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${s.bridgePort}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-LV-Token": s.token },
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function relTime(iso: string): string {
  const t = Date.parse(iso);
  if (!t) return "";
  const d = Math.floor((Date.now() - t) / 86400000);
  if (d <= 0) return "今天";
  if (d === 1) return "昨天";
  return `${d} 天前`;
}

async function pushRecent(item: { id: string; title: string; domain: string; col: string }) {
  const o = await chrome.storage.local.get("recent");
  const list = Array.isArray(o.recent) ? o.recent : [];
  const next = [{ ...item, time: "刚刚", seed: (item.title.length * 7) % 90 }, ...list].slice(0, 4);
  await chrome.storage.local.set({ recent: next });
  return next;
}

async function doSave(mode: string, form: SaveForm): Promise<SaveResult> {
  const s = await getSettings();
  const steps = stepsFor(mode, s.aiMode);
  if (!(await ping(rest(s)))) return { ok: false, error: "未连接 Joplin 桌面端，请检查服务地址与 Token", steps };
  const tab = await activeTab();
  if (!tab?.id) return { ok: false, error: "未检测到活动标签页，请切换到要剪藏的网页后重试", steps };
  const block = clipBlockReason(tab.url ?? "");
  if (block) return { ok: false, error: block, steps };

  emit(0, steps);
  let region: Region | null = null;
  let shotBlob: Blob | null = null;
  if (mode === "shot") {
    region = await runInPage(tab.id, selectRegion);
    if (!region) return { ok: false, cancelled: true, error: "已取消框选", steps };
    await sleep(180);
    const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const w = Math.round(region.width * region.dpr);
    const h = Math.round(region.height * region.dpr);
    const canvas = new OffscreenCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, error: "无法创建截图画布", steps };
    ctx.drawImage(bmp, Math.round(region.x * region.dpr), Math.round(region.y * region.dpr), w, h, 0, 0, w, h);
    shotBlob = await canvas.convertToBlob({ type: "image/png" });
  }

  let p: PagePayload | null = null;
  try {
    p = await runInPage<PagePayload>(tab.id, extractPage, MODE_TO_EXTRACT[mode] ?? "url");
  } catch {
    p = null;
  }
  if (!p) return { ok: false, error: "无法读取页面内容（浏览器内部或受保护页面不可剪藏）", steps };
  if (mode === "selected" && !p.selection.trim()) return { ok: false, error: "请先在页面上选中要剪藏的内容，再点击「选中内容」", steps };

  let ai: AiResult | null = null;
  let snapshot: string | undefined;
  let snapshotInfo = "";
  if (mode === "smart") {
    emit(1, steps);
    ai = await resolveAi(s, { title: form.title.trim() || p.title, url: p.url, text: p.text });
    emit(2, steps);
    if (p.html) {
      const res = await uploadResource(rest(s), new Blob([p.html], { type: "text/html" }), `linkvault-snapshot-${Date.now()}.html`, "text/html");
      snapshot = ":/" + res.id;
      snapshotInfo = `离线快照 ${(res.size / 1048576).toFixed(1)} MB · HTML`;
    }
  } else if (mode === "full") {
    emit(1, steps);
    const res = await uploadResource(rest(s), new Blob([p.html], { type: "text/html" }), `linkvault-snapshot-${Date.now()}.html`, "text/html");
    snapshot = ":/" + res.id;
    snapshotInfo = `离线快照 ${(res.size / 1048576).toFixed(1)} MB · HTML`;
  } else if (mode === "shot" && shotBlob && region) {
    const res = await uploadResource(rest(s), shotBlob, `linkvault-shot-${Date.now()}.png`, "image/png");
    snapshot = ":/" + res.id;
    snapshotInfo = `截图 PNG · ${Math.round(region.width * region.dpr)} × ${Math.round(region.height * region.dpr)}`;
  } else if (mode !== "url") {
    emit(1, steps);
  }

  const clip = MODE_TO_CLIP[mode] ?? "smart";
  const content = mode === "smart" ? p.text : mode === "simple" || mode === "fullmd" ? p.markdown : mode === "selected" ? p.selection : "";
  const tags = [...new Set([...form.tags, ...(ai?.kind === "ai" ? ai.tags : [])])];
  const meta: BookmarkMeta = {
    linkvault: true,
    url: p.url,
    title: form.title.trim() || p.title,
    description: p.description || undefined,
    cover: p.cover || undefined,
    tags,
    archived: false,
    unread: form.readLater,
    starred: form.star,
    clip_mode: clip,
    ai_summary: ai?.summary || undefined,
    snapshot,
    clipped_at: new Date().toISOString(),
  };
  const body = buildNoteBody(meta, { thoughts: form.thoughts, content });
  const { map: cols, list: colList } = await ensureCollections(rest(s));
  const folderId = cols[form.collectionKey] ?? cols[s.defaultCollection] ?? cols.inbox;
  emit(steps.length - 1, steps);
  const note = await createNote(rest(s), { title: meta.title, body, parent_id: folderId });
  await attachTags(rest(s), note.id, tags);
  const bookmark = parseNote(note.id, folderId, body)!;
  const colName = colList.find((c) => c.key === form.collectionKey)?.name ?? "收件箱";
  await pushRecent({ id: note.id, title: meta.title, domain: domainOf(p.url), col: colName });
  badge("✓", "#18a992");
  return { ok: true, bookmark, summary: ai?.summary ?? "", aiKind: ai?.kind ?? "extract", snapshotInfo, steps };
}

async function handle(msg: any): Promise<any> {
  switch (msg?.type) {
    case "init": {
      const s = await getSettings();
      const connected = await ping(rest(s));
      const tab = await activeTab();
      const tabUrl = tab?.url ?? "";
      let page: PagePayload | null = null;
      if (tab?.id && isClippableUrl(tabUrl)) {
        page = await runInPage<PagePayload>(tab.id, extractPage, "url").catch(() => null);
      }
      let collections: Record<string, string> | null = null;
      let collectionList: { key: string; name: string; folderId: string }[] | null = null;
      let recent: any[] = [];
      if (connected) {
        const c = await ensureCollections(rest(s)).catch(() => null);
        if (c) {
          collections = c.map;
          collectionList = c.list;
          const bs = await recentBookmarks(rest(s), collections).catch(() => []);
          const colOf = Object.fromEntries(Object.entries(collections).map(([k, id]) => [id, k]));
          recent = bs.map((b) => ({ id: b.id, title: b.title, domain: domainOf(b.url), col: colOf[b.folderId] ?? "inbox", time: relTime(b.clipped_at), seed: (b.title.length * 7) % 90 }));
        }
      }
      if (!recent.length) recent = (await chrome.storage.local.get("recent")).recent ?? [];
      return { ok: true, settings: s, connected, page, tabUrl, collections, collectionList, recent };
    }
    case "ping": {
      const s = await getSettings();
      return { ok: true, connected: await ping(rest(s)) };
    }
    case "settingsSet":
      return { ok: true, settings: await patchSettings(msg.patch ?? {}) };
    case "save":
      return doSave(String(msg.mode ?? "smart"), msg.form as SaveForm);
    case "suggest": {
      const s = await getSettings();
      if (s.aiMode === "off") return { ok: true, tags: [] };
      const tab = await activeTab();
      if (!tab?.id || !isClippableUrl(tab.url ?? "")) return { ok: true, tags: [] };
      const p = await runInPage<PagePayload>(tab.id, extractPage, "url").catch(() => null);
      if (!p) return { ok: true, tags: [] };
      const ai = await resolveAi(s, { title: p.title, url: p.url, text: p.text });
      return { ok: true, tags: ai.tags.slice(0, 3) };
    }
    case "openNote": {
      const s = await getSettings();
      const ok = await bridgePost(s, "/open", { id: msg.id });
      return ok ? { ok: true } : { ok: false, error: "无法连接桌面插件桥（127.0.0.1:41185），请确认 Joplin 已启动" };
    }
    case "openPanel": {
      const s = await getSettings();
      const ok = await bridgePost(s, "/panel", {});
      return ok ? { ok: true } : { ok: false, error: "无法连接桌面插件桥（127.0.0.1:41185），请确认 Joplin 已启动" };
    }
    case "recent": {
      const o = await chrome.storage.local.get("recent");
      return { ok: true, recent: o.recent ?? [] };
    }
    default:
      return { ok: false, error: "unknown message" };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handle(msg).then(sendResponse, (e) => sendResponse({ ok: false, error: String(e?.message ?? e) }));
  return true;
});

chrome.commands.onCommand.addListener((cmd) => {
  if (cmd !== "save-smart") return;
  (async () => {
    const s = await getSettings();
    const r = await doSave("smart", { title: "", collectionKey: s.defaultCollection, tags: [], thoughts: "", readLater: true, star: false });
    badge(r.ok ? "✓" : "!", r.ok ? "#18a992" : "#dd5252");
  })();
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeBackgroundColor({ color: "#18a992" });
});