import { Bookmark, DEFAULT_COLLECTIONS, ROOT_FOLDER_NAME, parseNote } from "shared/contract";

export interface RestConfig {
  restUrl: string;
  token: string;
}

export class RestError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

interface ReqOpts {
  query?: Record<string, string | number>;
  body?: unknown;
  form?: FormData;
}

async function req(cfg: RestConfig, method: string, path: string, opts: ReqOpts = {}): Promise<any> {
  const url = new URL(cfg.restUrl.replace(/\/+$/, "") + path);
  url.searchParams.set("token", cfg.token);
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, String(v));
  const init: RequestInit = { method };
  if (opts.form) {
    init.body = opts.form;
  } else if (opts.body !== undefined) {
    init.headers = { "Content-Type": "application/json" };
    init.body = JSON.stringify(opts.body);
  }
  const res = await fetch(url.toString(), init);
  if (!res.ok) throw new RestError(`Joplin REST ${method} ${path} → ${res.status}`, res.status);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function paged(cfg: RestConfig, path: string, query: Record<string, string | number> = {}): Promise<any[]> {
  const out: any[] = [];
  for (let page = 1; page <= 50; page++) {
    const r = await req(cfg, "GET", path, { query: { ...query, limit: 100, page } });
    const items = Array.isArray(r) ? r : (r?.items ?? []);
    out.push(...items);
    if (!r?.has_more || items.length === 0) break;
  }
  return out;
}

export async function ping(cfg: RestConfig): Promise<boolean> {
  if (!cfg.token) return false;
  try {
    await req(cfg, "GET", "/folders", { query: { limit: 1 } });
    return true;
  } catch {
    return false;
  }
}

export interface CollectionEntry {
  key: string;
  name: string;
  folderId: string;
}

export async function ensureCollections(cfg: RestConfig): Promise<{ map: Record<string, string>; list: CollectionEntry[] }> {
  const folders = await paged(cfg, "/folders");
  let root = folders.find((f) => f.title === ROOT_FOLDER_NAME && !f.parent_id);
  if (!root) root = await req(cfg, "POST", "/folders", { body: { title: ROOT_FOLDER_NAME } });
  const map: Record<string, string> = {};
  const list: CollectionEntry[] = [];
  for (const def of DEFAULT_COLLECTIONS) {
    let f = folders.find((x) => x.parent_id === root.id && x.title === def.name);
    if (!f) f = await req(cfg, "POST", "/folders", { body: { title: def.name, parent_id: root.id } });
    map[def.key] = f.id;
    list.push({ key: def.key, name: def.name, folderId: f.id });
  }
  // 桌面端自建的同级笔记本（如「测试」）也要出现在扩展的「保存到」里
  for (const f of folders) {
    if (f.parent_id !== root.id || list.some((c) => c.folderId === f.id)) continue;
    map[f.id] = f.id;
    list.push({ key: f.id, name: f.title, folderId: f.id });
  }
  return { map, list };
}

export async function createNote(cfg: RestConfig, note: { title: string; body: string; parent_id: string }): Promise<{ id: string }> {
  return req(cfg, "POST", "/notes", { body: note });
}

export async function attachTags(cfg: RestConfig, noteId: string, names: string[]): Promise<void> {
  if (!names.length) return;
  const tags = await paged(cfg, "/tags");
  for (const name of [...new Set(names)]) {
    let tag = tags.find((t) => t.title === name);
    if (!tag) tag = await req(cfg, "POST", "/tags", { body: { title: name } });
    try {
      await req(cfg, "POST", `/notes/${noteId}/tags`, { body: { id: tag.id } });
    } catch {
      // already linked
    }
  }
}

export async function uploadResource(cfg: RestConfig, blob: Blob, title: string, mime: string): Promise<{ id: string; size: number }> {
  const form = new FormData();
  form.append("props", JSON.stringify({ title, mime, filename: title }));
  // Joplin ClipperServer 用 formidable 解析后只读 files.data，字段名必须是 data
  form.append("data", blob, title);
  return req(cfg, "POST", "/resources", { form });
}

export interface RecentItem {
  id: string;
  title: string;
  domain: string;
  col: string;
  time: string;
  seed: number;
}

export async function recentBookmarks(cfg: RestConfig, collections: Record<string, string>): Promise<Bookmark[]> {
  const out: Bookmark[] = [];
  for (const folderId of Object.values(collections)) {
    const r = await req(cfg, "GET", `/folders/${folderId}/notes`, {
      query: { fields: "id,parent_id,title,body,updated_time", limit: 10, order_by: "updated_time", order_dir: "DESC" },
    });
    for (const n of Array.isArray(r) ? r : (r?.items ?? [])) {
      const b = parseNote(n.id, n.parent_id, n.body ?? "", n.updated_time);
      if (b) out.push(b);
    }
  }
  out.sort((a, b) => (b.clipped_at || "").localeCompare(a.clipped_at || ""));
  return out.slice(0, 4);
}