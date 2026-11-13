export type ClipMode = "smart" | "simple" | "full-md" | "full-html" | "selected" | "screenshot" | "url";

export const CLIP_MODE_LABEL: Record<ClipMode, string> = {
  smart: "智能书签",
  simple: "简易正文",
  "full-md": "完整网页 · Markdown",
  "full-html": "完整网页 · HTML",
  selected: "选中内容",
  screenshot: "框选截图",
  url: "仅存网址",
};

export const ROOT_FOLDER_NAME = "LinkVault";
export const REST_DEFAULT = "http://127.0.0.1:41184";
export const BRIDGE_PORT = 41185;
export const WORKBENCH_MARKER = "<!-- linkvault-workbench:v1 -->";
export const WORKBENCH_TITLE = "LinkVault 工作台";

export const DEFAULT_COLLECTIONS = [
  { key: "inbox", name: "收件箱" },
  { key: "dev", name: "技术开发" },
  { key: "design", name: "设计灵感" },
  { key: "research", name: "研究资料" },
  { key: "read", name: "稍后阅读" },
];

export interface BookmarkMeta {
  linkvault: true;
  url: string;
  title: string;
  description?: string;
  cover?: string;
  tags: string[];
  archived: boolean;
  unread: boolean;
  starred: boolean;
  clip_mode: ClipMode;
  ai_summary?: string;
  snapshot?: string;
  clipped_at: string;
}

export interface Bookmark extends BookmarkMeta {
  id: string;
  folderId: string;
  thoughts?: string;
  content?: string;
  updatedTime?: number;
}

const esc = (s: string) => JSON.stringify(s);

export function serializeFrontmatter(meta: BookmarkMeta): string {
  const lines: string[] = ["---"];
  lines.push("linkvault: true");
  lines.push(`url: ${esc(meta.url)}`);
  lines.push(`title: ${esc(meta.title)}`);
  if (meta.description) lines.push(`description: ${esc(meta.description)}`);
  if (meta.cover) lines.push(`cover: ${esc(meta.cover)}`);
  lines.push(`tags: ${JSON.stringify(meta.tags)}`);
  lines.push(`archived: ${meta.archived}`);
  lines.push(`unread: ${meta.unread}`);
  lines.push(`starred: ${meta.starred}`);
  lines.push(`clip_mode: ${meta.clip_mode}`);
  if (meta.ai_summary) lines.push(`ai_summary: ${esc(meta.ai_summary)}`);
  if (meta.snapshot) lines.push(`snapshot: ${esc(meta.snapshot)}`);
  lines.push(`clipped_at: ${esc(meta.clipped_at)}`);
  lines.push("---");
  return lines.join("\n");
}

export function parseFrontmatter(body: string): { meta: Record<string, unknown>; content: string } | null {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(body);
  if (!m) return null;
  const meta: Record<string, unknown> = {};
  for (const line of m[1].split("\n")) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
    if (!kv) continue;
    const raw = kv[2];
    try {
      meta[kv[1]] = JSON.parse(raw);
    } catch {
      meta[kv[1]] = raw;
    }
  }
  return { meta, content: body.slice(m[0].length) };
}

export function isLinkVaultBody(body: string): boolean {
  const p = parseFrontmatter(body);
  return !!p && p.meta.linkvault === true;
}

export interface BodyParts {
  thoughts?: string;
  content?: string;
}

export function buildNoteBody(meta: BookmarkMeta, parts: BodyParts): string {
  const out: string[] = [];
  if (meta.cover) out.push(`![封面](${meta.cover})\n\n`);
  if (meta.ai_summary) out.push(`> ${meta.ai_summary}\n\n`);
  if (parts.thoughts) out.push(`**我的想法**：${parts.thoughts}\n\n`);
  if (parts.content) out.push(`---\n\n${parts.content}\n\n`);
  if (meta.snapshot) {
    out.push(meta.clip_mode === "screenshot" ? `![框选截图](${meta.snapshot})\n` : `[离线快照](${meta.snapshot})\n`);
  }
  return serializeFrontmatter(meta) + "\n\n" + out.join("");
}

export function parseNote(id: string, folderId: string, body: string, updatedTime?: number): Bookmark | null {
  const p = parseFrontmatter(body);
  if (!p || p.meta.linkvault !== true) return null;
  const meta = p.meta as unknown as BookmarkMeta;
  const thoughts = /\*\*我的想法\*\*：([^\n]+)/.exec(p.content)?.[1];
  const segs = p.content.split(/\n---\n/);
  let clipped = segs.length > 1 ? segs.slice(1).join("\n---\n") : "";
  clipped = clipped
    .split("\n")
    .filter((l) => !/^\[离线快照\]\(:\/[^)]*\)\s*$/.test(l) && !/^!\[框选截图\]\(:\/[^)]*\)\s*$/.test(l))
    .join("\n")
    .trim();
  return {
    id,
    folderId,
    linkvault: true,
    url: String(meta.url ?? ""),
    title: String(meta.title ?? "未命名收藏"),
    description: meta.description ? String(meta.description) : undefined,
    cover: meta.cover ? String(meta.cover) : undefined,
    tags: Array.isArray(meta.tags) ? meta.tags.map(String) : [],
    archived: meta.archived === true,
    unread: meta.unread === true,
    starred: meta.starred === true,
    clip_mode: (meta.clip_mode as ClipMode) ?? "smart",
    ai_summary: meta.ai_summary ? String(meta.ai_summary) : undefined,
    snapshot: meta.snapshot ? String(meta.snapshot) : undefined,
    clipped_at: String(meta.clipped_at ?? ""),
    thoughts,
    content: clipped,
    updatedTime,
  };
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

// Chrome 禁止对应用商店等受保护页面注入脚本（"The extensions gallery cannot be scripted."），
// 它们虽是 https 但不可剪藏；返回 null 表示可剪藏，否则返回给用户的原因文案。
export function clipBlockReason(url: string): string | null {
  if (!url) return "未检测到活动标签页，请切换到要保存的网页后再试。";
  if (!/^https?:/i.test(url)) return `当前是 ${url.split(":")[0]} 页面，仅支持 http/https 网页。请切换到要保存的网页后再试。`;
  let host = "";
  let path = "";
  try {
    const u = new URL(url);
    host = u.hostname;
    path = u.pathname;
  } catch {
    return "无法解析当前页面地址，请切换到要保存的网页后再试。";
  }
  const isStore =
    (host === "chrome.google.com" && path.startsWith("/webstore")) ||
    host === "chromewebstore.google.com" ||
    host.endsWith(".chromewebstore.google.com");
  if (isStore) return "当前是 Chrome 应用商店页面，浏览器禁止扩展读取；请切换到要保存的网页后再试。";
  return null;
}

export function isClippableUrl(url: string): boolean {
  return clipBlockReason(url) === null;
}
