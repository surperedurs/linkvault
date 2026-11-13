import joplin from "api";
import { parse } from "node-html-parser";
import {
  Bookmark,
  BookmarkMeta,
  ClipMode,
  DEFAULT_COLLECTIONS,
  ROOT_FOLDER_NAME,
  WORKBENCH_MARKER,
  WORKBENCH_TITLE,
  buildNoteBody,
  parseNote,
} from "shared/contract";

export interface Collection {
  id: string;
  key: string;
  name: string;
}

export interface AddInput {
  url: string;
  title: string;
  description?: string;
  cover?: string;
  tags: string[];
  collectionId: string;
  thoughts?: string;
  clip_mode: ClipMode;
  ai_summary?: string;
  snapshot?: string;
  content?: string;
  unread: boolean;
  starred: boolean;
}

const asItems = (r: any): any[] => (Array.isArray(r) ? r : (r?.items ?? []));

// Joplin data API 单页上限 100，超出抛 "Limit out of bond"；需分页取全量
const PAGE_LIMIT = 100;
async function getAllPages(path: any[], query: Record<string, unknown> = {}): Promise<any[]> {
  const out: any[] = [];
  let page = 1;
  for (;;) {
    const r: any = await joplin.data.get(path, { ...query, limit: PAGE_LIMIT, page });
    const items = asItems(r);
    out.push(...items);
    if (items.length < PAGE_LIMIT || r?.has_more === false || page >= 1000) break;
    page++;
  }
  return out;
}

export async function allFolders(): Promise<any[]> {
  return getAllPages(["folders"]);
}

export async function ensureCollections(): Promise<{ rootId: string; collections: Collection[] }> {
  const folders = await allFolders();
  let root = folders.find((f) => f.title === ROOT_FOLDER_NAME && !f.parent_id);
  if (!root) root = await joplin.data.post(["folders"], null, { title: ROOT_FOLDER_NAME });
  const collections: Collection[] = [];
  for (const def of DEFAULT_COLLECTIONS) {
    let f = folders.find((x) => x.parent_id === root.id && x.title === def.name);
    if (!f) f = await joplin.data.post(["folders"], null, { title: def.name, parent_id: root.id });
    collections.push({ id: f.id, key: def.key, name: def.name });
  }
  // 桌面端自建的同级笔记本（如「测试」）也要进入工作台分类与统计
  for (const f of folders) {
    if (f.parent_id !== root.id || collections.some((c) => c.id === f.id)) continue;
    collections.push({ id: f.id, key: f.id, name: f.title });
  }
  return { rootId: root.id, collections };
}

export async function ensureWorkbenchNote(): Promise<{ id: string; title: string }> {
  const { rootId } = await ensureCollections();
  const notes = await getAllPages(["folders", rootId, "notes"], { fields: "id,title,body" });
  const found = notes.find((n) => String(n.body ?? "").includes(WORKBENCH_MARKER));
  if (found) return found;
  return joplin.data.post(["notes"], null, {
    title: WORKBENCH_TITLE,
    parent_id: rootId,
    body: `${WORKBENCH_MARKER}\n\n# ${WORKBENCH_TITLE}\n\n通过「工具 → 打开 LinkVault 收藏库」或直接选中本笔记进入卡片视图。收藏内容仍是普通 Joplin 笔记，点击其他笔记不受工作台影响。`,
  });
}

export async function listBookmarks(): Promise<Bookmark[]> {
  const { rootId, collections } = await ensureCollections();
  const ids = [rootId, ...collections.map((c) => c.id)];
  const out: Bookmark[] = [];
  for (const folderId of ids) {
    const notes = await getAllPages(["folders", folderId, "notes"], {
      fields: "id,parent_id,title,body,updated_time",
    });
    for (const n of notes) {
      const b = parseNote(n.id, n.parent_id, n.body ?? "", n.updated_time);
      // 工作台只展示一键智能书签；经典模式（官方功能）剪藏仍是普通笔记，但不进入收藏页
      if (b && b.clip_mode === "smart") out.push(b);
    }
  }
  out.sort((a, b) => (b.clipped_at || "").localeCompare(a.clipped_at || ""));
  return out;
}

export async function attachTags(noteId: string, names: string[]): Promise<void> {
  if (!names.length) return;
  const existing = await getAllPages(["tags"]);
  for (const name of [...new Set(names)]) {
    let tag = existing.find((t) => t.title === name);
    if (!tag) tag = await joplin.data.post(["tags"], null, { title: name });
    try {
      await joplin.data.post(["notes", noteId, "tags"], null, { id: tag.id });
    } catch {
      // already linked
    }
  }
}

export async function addBookmark(input: AddInput): Promise<Bookmark> {
  const meta: BookmarkMeta = {
    linkvault: true,
    url: input.url,
    title: input.title,
    description: input.description,
    cover: input.cover,
    tags: input.tags,
    archived: false,
    unread: input.unread,
    starred: input.starred,
    clip_mode: input.clip_mode,
    ai_summary: input.ai_summary,
    snapshot: input.snapshot,
    clipped_at: new Date().toISOString(),
  };
  const body = buildNoteBody(meta, { thoughts: input.thoughts, content: input.content });
  const note = await joplin.data.post(["notes"], null, {
    title: input.title,
    body,
    parent_id: input.collectionId,
  });
  await attachTags(note.id, input.tags);
  return parseNote(note.id, input.collectionId, body)!;
}

export async function getBookmark(id: string): Promise<Bookmark | null> {
  const n = await joplin.data.get(["notes", id], { fields: "id,parent_id,body,updated_time" });
  return parseNote(n.id, n.parent_id, n.body ?? "", n.updated_time);
}

export async function updateBookmark(
  id: string,
  patch: Partial<BookmarkMeta> & { thoughts?: string; content?: string }
): Promise<Bookmark | null> {
  const cur = await getBookmark(id);
  if (!cur) return null;
  const meta: BookmarkMeta = {
    linkvault: true,
    url: patch.url ?? cur.url,
    title: patch.title ?? cur.title,
    description: patch.description ?? cur.description,
    cover: patch.cover ?? cur.cover,
    tags: patch.tags ?? cur.tags,
    archived: patch.archived ?? cur.archived,
    unread: patch.unread ?? cur.unread,
    starred: patch.starred ?? cur.starred,
    clip_mode: patch.clip_mode ?? cur.clip_mode,
    ai_summary: patch.ai_summary ?? cur.ai_summary,
    snapshot: patch.snapshot ?? cur.snapshot,
    clipped_at: cur.clipped_at,
  };
  const thoughts = patch.thoughts !== undefined ? patch.thoughts : cur.thoughts;
  const content = patch.content !== undefined ? patch.content : cur.content;
  const body = buildNoteBody(meta, { thoughts, content });
  await joplin.data.put(["notes", id], null, { title: meta.title, body });
  if (patch.tags) {
    const linked = asItems(await joplin.data.get(["notes", id, "tags"]));
    for (const t of linked) {
      if (!meta.tags.includes(t.title)) {
        await joplin.data.delete(["notes", id, "tags", t.id]);
      }
    }
    await attachTags(id, meta.tags);
  }
  return parseNote(id, cur.folderId, body)!;
}

export async function deleteBookmarks(ids: string[]): Promise<void> {
  for (const id of ids) await joplin.data.delete(["notes", id]);
}

export async function moveBookmarks(ids: string[], folderId: string): Promise<void> {
  for (const id of ids) await joplin.data.put(["notes", id], null, { parent_id: folderId });
}

export async function bulkTags(ids: string[], names: string[], mode: "add" | "remove"): Promise<void> {
  for (const id of ids) {
    const cur = await getBookmark(id);
    if (!cur) continue;
    const tags = mode === "add" ? [...new Set([...cur.tags, ...names])] : cur.tags.filter((t) => !names.includes(t));
    await updateBookmark(id, { tags });
  }
}

export async function setFlags(ids: string[], flags: { unread?: boolean; starred?: boolean; archived?: boolean }): Promise<void> {
  for (const id of ids) await updateBookmark(id, flags);
}

export async function attachResource(buf: Buffer, title: string, mime: string): Promise<string> {
  const os = require("os") as typeof import("os");
  const fs = require("fs") as typeof import("fs");
  const path = require("path") as typeof import("path");
  const tmp = path.join(os.tmpdir(), `linkvault-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  fs.writeFileSync(tmp, buf);
  try {
    const res = await joplin.data.post(["resources"], null, { title, mime, filename: title }, [{ path: tmp }]);
    return res.id as string;
  } finally {
    fs.unlinkSync(tmp);
  }
}

export interface FetchedPage {
  title: string;
  description: string;
  cover: string;
  text: string;
  html: string;
}

export async function fetchPage(url: string): Promise<FetchedPage> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (LinkVault/1.1)" },
      signal: ctrl.signal,
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const html = (await res.text()).slice(0, 2_000_000);
    const doc = parse(html);
    const meta = (sel: string) => doc.querySelector(sel)?.getAttribute("content") ?? "";
    const title =
      meta('meta[property="og:title"]') || doc.querySelector("title")?.text?.trim() || url;
    const description = meta('meta[name="description"]') || meta('meta[property="og:description"]');
    const cover = meta('meta[property="og:image"]');
    const blocks = doc.querySelectorAll("article p, main p, p");
    const text = blocks
      .map((b) => b.text.replace(/\s+/g, " ").trim())
      .filter((t) => t.length > 20)
      .join("\n")
      .slice(0, 12000);
    return { title, description, cover, text, html };
  } finally {
    clearTimeout(timer);
  }
}
