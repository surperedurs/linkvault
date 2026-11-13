import { useEffect, useMemo, useRef, useState } from "react";
import CSS from "../../shared/lv.css";
import { Bookmark, ClipMode, CLIP_MODE_LABEL, domainOf } from "shared/contract";

const ICONS = {
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>,
  plus: <><path d="M12 5v14M5 12h14" /></>,
  x: <><path d="M18 6 6 18M6 6l12 12" /></>,
  check: <><path d="m4 12.5 5 5L20 6.5" /></>,
  chevDown: <><path d="m6 9 6 6 6-6" /></>,
  grid: <><rect x="3.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="3.5" width="7" height="7" rx="1.5" /><rect x="3.5" y="13.5" width="7" height="7" rx="1.5" /><rect x="13.5" y="13.5" width="7" height="7" rx="1.5" /></>,
  list: <><path d="M8 6h13M8 12h13M8 18h13" /><circle cx="4" cy="6" r="1" /><circle cx="4" cy="12" r="1" /><circle cx="4" cy="18" r="1" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  moon: <><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" /></>,
  star: <><path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8L12 3Z" /></>,
  archive: <><rect x="3" y="4" width="18" height="5" rx="1" /><path d="M5 9v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4" /></>,
  trash: <><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m3 0v12a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V7M10 11v6M14 11v6" /></>,
  external: <><path d="M14 4h6v6M20 4 11 13M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" /></>,
  tag: <><path d="M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8L3 11Z" /><circle cx="8" cy="8" r="1.4" /></>,
  folder: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" /></>,
  inbox: <><path d="M3 13h5l2 3h4l2-3h5" /><path d="M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  link: <><path d="M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 10a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13.5" r="3.5" /></>,
  book: <><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14ZM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" /></>,
  refresh: <><path d="M21 12a9 9 0 1 1-2.6-6.3M21 3v6h-6" /></>,
  copy: <><rect x="9" y="9" width="12" height="12" rx="2" /><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" /></>,
  bookmark: <><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1Z" /></>,
  sync: <><path d="M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3m13 5h3a2 2 0 0 0 2-2v-3" /></>,
  edit: <><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" /></>,
  move: <><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" /><path d="M12 10v6m0-6-2.5 2.5M12 10l2.5 2.5" /></>,
  sparkles: <><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" /></>,
  code: <><path d="m8 7-5 5 5 5m8-10 5 5-5 5M14 4l-4 16" /></>,
  pen: <><path d="m14.5 4.5 5 5L8 21H3v-5L14.5 4.5ZM12 7l5 5" /></>,
  box: <><path d="M3 8l9-5 9 5v8l-9 5-9-5V8Z" /><path d="M3 8l9 5 9-5M12 13v8" /></>,
  alert: <><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 9.5v4.5m0 3v.01" /></>,
} as const;

type IconName = keyof typeof ICONS;

function Icon({ name, size = 16, fill = false, className }: { name: IconName; size?: number; fill?: boolean; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={fill ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function Cover({ seed, className }: { seed: number; className?: string }) {
  const uid = useRef(`lv${seed}${Math.random().toString(36).slice(2, 7)}`).current;
  const rnd = (n: number) => {
    const x = Math.sin(seed * 127.1 + n * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  const hues = [[243, 268], [212, 248], [168, 196], [262, 305], [205, 172], [28, 338]][Math.floor(rnd(0) * 6) % 6];
  const h1 = hues[0];
  const h2 = hues[1];
  const variant = seed % 3;
  const w = (o: number) => `rgba(255,255,255,${o})`;
  const acc = `hsl(${h1} 85% 66% / 0.55)`;
  return (
    <svg className={className} viewBox="0 0 320 176" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id={`cg${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={`hsl(${h1} 60% 24%)`} />
          <stop offset="1" stopColor={`hsl(${h2} 56% 13%)`} />
        </linearGradient>
        <radialGradient id={`cr${uid}`} cx="0.82" cy="0.12" r="1.1">
          <stop offset="0" stopColor={`hsl(${h1} 85% 62% / 0.34)`} />
          <stop offset="1" stopColor="rgba(0,0,0,0)" />
        </radialGradient>
      </defs>
      <rect width="320" height="176" fill={`url(#cg${uid})`} />
      <rect width="320" height="176" fill={`url(#cr${uid})`} />
      {variant === 0 && (
        <g>
          <rect x="16" y="14" width="288" height="13" rx="6.5" fill={w(0.1)} />
          <circle cx="26" cy="20.5" r="3" fill={acc} />
          <rect x="36" y="18" width="34" height="5" rx="2.5" fill={w(0.16)} />
          <rect x="16" y="40" width="180" height="86" rx="8" fill={w(0.12)} />
          <rect x="16" y="40" width="180" height="9" rx="4" fill={acc} />
          <rect x="208" y="44" width="96" height="8" rx="4" fill={w(0.2)} />
          <rect x="208" y="60" width="84" height="6" rx="3" fill={w(0.11)} />
          <rect x="208" y="72" width="90" height="6" rx="3" fill={w(0.11)} />
          <rect x="208" y="84" width="70" height="6" rx="3" fill={w(0.11)} />
          <rect x="208" y="102" width="52" height="14" rx="7" fill={acc} />
          <rect x="16" y="138" width="200" height="6" rx="3" fill={w(0.1)} />
          <rect x="16" y="150" width="156" height="6" rx="3" fill={w(0.07)} />
        </g>
      )}
      {variant === 1 && (
        <g>
          <rect x="16" y="14" width="62" height="148" rx="8" fill={w(0.09)} />
          <rect x="26" y="26" width="42" height="6" rx="3" fill={w(0.18)} />
          <rect x="26" y="42" width="34" height="5" rx="2.5" fill={w(0.1)} />
          <rect x="26" y="54" width="38" height="5" rx="2.5" fill={w(0.1)} />
          <rect x="26" y="66" width="30" height="5" rx="2.5" fill={acc} />
          <rect x="90" y="14" width="102" height="46" rx="8" fill={w(0.12)} />
          <rect x="200" y="14" width="104" height="46" rx="8" fill={acc} />
          <rect x="90" y="68" width="214" height="38" rx="8" fill={w(0.09)} />
          <rect x="90" y="114" width="102" height="48" rx="8" fill={w(0.12)} />
          <rect x="200" y="114" width="104" height="48" rx="8" fill={w(0.09)} />
        </g>
      )}
      {variant === 2 && (
        <g>
          <rect x="88" y="26" width="144" height="12" rx="6" fill={w(0.2)} />
          <rect x="108" y="46" width="104" height="7" rx="3.5" fill={w(0.11)} />
          <rect x="72" y="60" width="176" height="7" rx="3.5" fill={w(0.11)} />
          <rect x="128" y="80" width="64" height="18" rx="9" fill={acc} />
          <rect x="40" y="112" width="112" height="46" rx="8" fill={w(0.11)} />
          <rect x="168" y="112" width="112" height="46" rx="8" fill={w(0.11)} />
          <rect x="52" y="124" width="56" height="6" rx="3" fill={w(0.16)} />
          <rect x="180" y="124" width="56" height="6" rx="3" fill={w(0.16)} />
        </g>
      )}
    </svg>
  );
}

function Favicon({ domain, seed, size = 18 }: { domain: string; seed: number; size?: number }) {
  const hue = [243, 212, 168, 262, 28, 338, 205][seed % 7];
  return (
    <span className="lv-fav" style={{ width: size, height: size, fontSize: size * 0.56, background: `hsl(${hue} 68% 52%)`, borderRadius: size * 0.28 }}>
      {domain.replace(/^www\./, "").charAt(0).toUpperCase()}
    </span>
  );
}

function hashStr(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function fmtDays(d: number) {
  if (d <= 0) return "今天";
  if (d === 1) return "昨天";
  return `${d} 天前`;
}

interface Toast {
  id: number;
  msg: string;
  icon: IconName;
  tone?: "ok" | "info" | "warn";
  undo?: () => void;
}

function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const idRef = useRef(1);
  const dismiss = (id: number) => setToasts((t) => t.filter((x) => x.id !== id));
  const push = (msg: string, icon: IconName = "check", tone: Toast["tone"] = "ok", undo?: () => void) => {
    const id = idRef.current++;
    setToasts((t) => [...t.slice(-2), { id, msg, icon, tone, undo }]);
    window.setTimeout(() => dismiss(id), 4600);
  };
  return { toasts, push, dismiss };
}

function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="lv-toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`lv-toast lv-toast-${t.tone || "ok"}`}>
          <Icon name={t.icon} size={15} />
          <span className="lv-toast-msg">{t.msg}</span>
          {t.undo && (
            <button className="lv-toast-undo" onClick={() => { t.undo?.(); dismiss(t.id); }}>撤销</button>
          )}
          <button className="lv-toast-x" onClick={() => dismiss(t.id)} aria-label="关闭提示"><Icon name="x" size={12} /></button>
        </div>
      ))}
    </div>
  );
}

function TagEditor({ tags, onChange }: { tags: string[]; onChange: (t: string[]) => void }) {
  const [val, setVal] = useState("");
  const add = () => {
    const t = val.trim().replace(/[,，]$/, "");
    if (t && !tags.includes(t)) onChange([...tags, t]);
    setVal("");
  };
  return (
    <div className="lv-tag-edit">
      {tags.map((t) => (
        <span key={t} className="lv-mini-tag ed">{t}<button onClick={() => onChange(tags.filter((x) => x !== t))} aria-label={`移除标签 ${t}`}><Icon name="x" size={10} /></button></span>
      ))}
      <input
        value={val}
        placeholder="+ 添加标签"
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } }}
        onBlur={add}
        aria-label="添加标签"
      />
    </div>
  );
}

const COLMETA: Record<string, { color: string; icon: IconName }> = {
  inbox: { color: "#f6b95c", icon: "inbox" },
  dev: { color: "#6c69f5", icon: "code" },
  design: { color: "#e879c9", icon: "pen" },
  research: { color: "#5cb8f6", icon: "box" },
  read: { color: "#3fd6c0", icon: "book" },
};

interface Collection { id: string; key: string; name: string }

const api = (msg: unknown): Promise<any> => webviewApi.postMessage(msg);

const OVERRIDE_CSS = `
html,body{margin:0;padding:0;height:100%;overflow:hidden}
.lv-webview{height:100vh;display:flex;flex-direction:column;position:relative;overflow:hidden;background:var(--bg1);font-family:"Segoe UI","Microsoft YaHei","PingFang SC",system-ui,sans-serif;font-size:13px;line-height:1.5}
.lv-webview *,.lv-webview *::before,.lv-webview *::after{box-sizing:border-box;margin:0;padding:0}
.lv-webview :where(button){font:inherit;color:inherit;background:none;border:none;cursor:pointer}
.lv-webview :where(input,select,textarea){font:inherit;color:inherit}
.lv-webview :focus-visible{outline:2px solid var(--pri2);outline-offset:2px;border-radius:4px}
.lv-webview ::-webkit-scrollbar{width:9px;height:9px}
.lv-webview ::-webkit-scrollbar-track{background:transparent}
.lv-webview ::-webkit-scrollbar-thumb{background:var(--bg4);border-radius:8px;border:2px solid transparent;background-clip:content-box}
.lv-webview .lv-body{flex:1;min-height:0}
.lv-content-pre{background:var(--bg2);border:1px solid var(--line);border-radius:9px;padding:8px 10px;font-size:11px;line-height:1.6;color:var(--tx2);max-height:180px;overflow:auto;white-space:pre-wrap;word-break:break-word;font-family:inherit;margin:0}
.lv-d-ai{margin-top:12px}
.lv-cover img{width:100%;height:100%;object-fit:cover;display:block}
.lv-d-cover img{width:100%;height:100%;object-fit:cover;display:block}
.lv-row-cover img{width:100%;height:100%;object-fit:cover;display:block}
`;

export default function App() {
  const [ready, setReady] = useState(false);
  const [items, setItems] = useState<Bookmark[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [col, setCol] = useState<string>("all");
  const [chip, setChip] = useState<"all" | "unread" | "starred">("all");
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "old" | "title">("new");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drawerId, setDrawerId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const { toasts, push, dismiss } = useToasts();
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    (async () => {
      const r = await api({ type: "init" });
      setCollections(r.collections);
      setItems(r.bookmarks);
      setTheme(r.settings?.theme === "light" ? "light" : "dark");
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    webviewApi.onMessage((msg: any) => {
      // refresh 同时重取分类：Joplin 侧新建的笔记本要即时进入侧栏
      if (msg?.type === "refresh") api({ type: "init" }).then((r) => { setCollections(r.collections); setItems(r.bookmarks); });
    });
  }, []);

  const refresh = async () => setItems(await api({ type: "list" }));
  const merge = (b: Bookmark | null) => {
    if (!b) return;
    setItems((arr) => arr.map((x) => (x.id === b.id ? b : x)));
  };

  const keyOf = (b: Bookmark) => collections.find((c) => c.id === b.folderId)?.key ?? "inbox";
  const daysOf = (b: Bookmark) => Math.max(0, Math.floor((Date.now() - new Date(b.clipped_at || Date.now()).getTime()) / 86400000));
  const seedOf = (b: Bookmark) => (hashStr(b.id || b.url) % 90) + 13;

  const visible = useMemo(() => {
    let arr = items.filter((b) => (col === "all" ? !b.archived : col === "archived" ? b.archived : keyOf(b) === col && !b.archived));
    if (chip === "unread") arr = arr.filter((b) => b.unread);
    if (chip === "starred") arr = arr.filter((b) => b.starred);
    if (tag) arr = arr.filter((b) => b.tags.includes(tag));
    const q = query.trim().toLowerCase();
    if (q) arr = arr.filter((b) => (b.title + b.url + (b.description ?? "") + b.tags.join(" ")).toLowerCase().includes(q));
    arr = [...arr].sort((a, b) =>
      sort === "new" ? daysOf(a) - daysOf(b) : sort === "old" ? daysOf(b) - daysOf(a) : a.title.localeCompare(b.title, "zh")
    );
    return arr;
  }, [items, col, chip, tag, query, sort, collections]);

  const allTags = useMemo(() => {
    const m = new Map<string, number>();
    items.forEach((b) => b.tags.forEach((t) => m.set(t, (m.get(t) || 0) + 1)));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  }, [items]);

  const drawer = drawerId ? items.find((b) => b.id === drawerId) || null : null;
  const colName = col === "all" ? "全部收藏" : col === "archived" ? "归档" : collections.find((c) => c.key === col)?.name || "";
  const countOf = (c: string) => items.filter((b) => (c === "all" ? !b.archived : c === "archived" ? b.archived : keyOf(b) === c && !b.archived)).length;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setDrawerId(null); setAddOpen(false); setMoveOpen(false); }
      if (e.key === "/" && !(e.target instanceof HTMLInputElement) && !(e.target instanceof HTMLTextAreaElement)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleSelect = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const openLink = (b: Bookmark) => {
    api({ type: "openExternal", url: b.url });
    push(`已在浏览器打开 ${domainOf(b.url)}`, "external", "info");
  };

  const toggleStar = async (b: Bookmark) => merge(await api({ type: "update", id: b.id, patch: { starred: !b.starred } }));

  const archive = async (b: Bookmark, on: boolean) => {
    merge(await api({ type: "update", id: b.id, patch: { archived: on } }));
    push(on ? "已归档 1 项" : "已取消归档", "archive", "ok", on ? () => archive(b, false) : undefined);
  };

  const removeWithUndo = async (ids: string[], label: string) => {
    const removed = items.filter((b) => ids.includes(b.id));
    setItems((arr) => arr.filter((b) => !ids.includes(b.id)));
    setSelected(new Set());
    setDrawerId(null);
    await api({ type: "delete", ids });
    push(label, "trash", "warn", async () => {
      for (const b of removed) await api({ type: "restore", bookmark: b });
      await refresh();
    });
  };

  const bulkArchive = async () => {
    const ids = [...selected];
    setSelected(new Set());
    setItems(await api({ type: "flags", ids, flags: { archived: true } }));
    push(`已归档 ${ids.length} 项`, "archive", "ok", async () => {
      setItems(await api({ type: "flags", ids, flags: { archived: false } }));
    });
  };

  const bulkMove = async (target: Collection) => {
    const ids = [...selected];
    setSelected(new Set());
    setMoveOpen(false);
    setItems(await api({ type: "move", ids, folderId: target.id }));
    push(`已移动到「${target.name}」`, "move", "ok");
  };

  const openDrawer = async (b: Bookmark) => {
    setDrawerId(b.id);
    if (b.unread) merge(await api({ type: "update", id: b.id, patch: { unread: false } }));
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    api({ type: "settingsSet", key: "theme", value: next });
  };

  if (!ready) {
    return (
      <div className="lv-app lv-webview" data-theme="dark">
        <style>{OVERRIDE_CSS + CSS}</style>
        <div className="lv-empty" style={{ margin: "auto" }}><span className="lv-spin lg" />正在加载收藏库…</div>
      </div>
    );
  }

  return (
    <div className="lv-app lv-webview" data-theme={theme}>
      <style>{OVERRIDE_CSS + CSS}</style>
      <div className="lv-body">
        <aside className="lv-side lv-scroll">
          <div className="lv-side-sec lv-side-brand"><Icon name="bookmark" size={12} />LINKVAULT 收藏夹</div>
          <button className={`lv-side-item${col === "all" ? " on" : ""}`} onClick={() => { setCol("all"); setChip("all"); }}>
            <Icon name="grid" size={14} />全部收藏<span className="lv-side-count">{countOf("all")}</span>
          </button>
          {collections.map((c) => (
            <button key={c.id} className={`lv-side-item${col === c.key ? " on" : ""}`} onClick={() => { setCol(c.key); setChip("all"); }}>
              <span className="lv-coldot" style={{ background: COLMETA[c.key]?.color ?? "#6c69f5" }} />
              {c.name}
              <span className="lv-side-count">{countOf(c.key)}</span>
            </button>
          ))}
          <button className={`lv-side-item${col === "archived" ? " on" : ""}`} onClick={() => { setCol("archived"); setChip("all"); }}>
            <Icon name="archive" size={14} />归档<span className="lv-side-count">{countOf("archived")}</span>
          </button>
          <div className="lv-side-sec">标签</div>
          <div className="lv-side-tags">
            {allTags.map(([t, n]) => (
              <button key={t} className={`lv-tagchip${tag === t ? " on" : ""}`} onClick={() => setTag(tag === t ? null : t)}>
                {t}<span>{n}</span>
              </button>
            ))}
          </div>
          <div className="lv-sync"><span className="lv-sync-dot" />随 Joplin 同步 · E2EE</div>
        </aside>

        <main className="lv-plugin">
          <div className="lv-phead">
            <div className="lv-ptitle">
              {col !== "all" && col !== "archived" && <span className="lv-coldot lg" style={{ background: COLMETA[col]?.color }} />}
              {col === "archived" && <Icon name="archive" size={17} />}
              <h2>{colName}</h2>
              <span className="lv-count-pill">{visible.length} 条</span>
            </div>
            <div className="lv-pactions">
              <div className="lv-search">
                <Icon name="search" size={14} />
                <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索标题、URL、标签…" aria-label="搜索收藏" />
                {query ? (
                  <button onClick={() => setQuery("")} aria-label="清空搜索"><Icon name="x" size={12} /></button>
                ) : (
                  <kbd>/</kbd>
                )}
              </div>
              <select className="lv-select" value={sort} onChange={(e) => setSort(e.target.value as "new" | "old" | "title")} aria-label="排序">
                <option value="new">最新收藏</option>
                <option value="old">最早收藏</option>
                <option value="title">标题 A→Z</option>
              </select>
              <div className="lv-seg" role="group" aria-label="视图切换">
                <button className={view === "grid" ? "on" : ""} onClick={() => setView("grid")} aria-label="网格视图"><Icon name="grid" size={14} /></button>
                <button className={view === "list" ? "on" : ""} onClick={() => setView("list")} aria-label="列表视图"><Icon name="list" size={14} /></button>
              </div>
              <button className="lv-iconbtn" onClick={toggleTheme} aria-label="切换明暗主题">
                <Icon name={theme === "dark" ? "sun" : "moon"} size={15} />
              </button>
              <button className="lv-addbtn" onClick={() => setAddOpen(true)}><Icon name="plus" size={14} />添加收藏</button>
            </div>
          </div>

          <div className="lv-chips">
            {(["all", "unread", "starred"] as const).map((f) => (
              <button key={f} className={`lv-chip${chip === f ? " on" : ""}`} onClick={() => setChip(f)}>
                {f === "all" ? "全部" : f === "unread" ? "未读" : "已收藏"}
                {f === "unread" && <span className="lv-chip-n">{items.filter((b) => b.unread && !b.archived).length}</span>}
                {f === "starred" && <Icon name="star" size={11} fill />}
              </button>
            ))}
            {tag && (
              <button className="lv-chip lv-chip-tag on" onClick={() => setTag(null)}>
                <Icon name="tag" size={11} />{tag}<Icon name="x" size={11} />
              </button>
            )}
            {query && <span className="lv-result-hint">“{query}” 的结果</span>}
          </div>

          <div className="lv-content lv-scroll">
            {visible.length === 0 ? (
              <div className="lv-empty">
                <svg width="72" height="72" viewBox="0 0 32 32" aria-hidden="true">
                  <path d="M9 4h14a1 1 0 0 1 1 1v23l-8-4.6L8 28V5a1 1 0 0 1 1-1Z" fill="none" stroke="currentColor" strokeWidth="1.4" opacity="0.4" />
                  <path d="M13 12h6M13 16h4" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" opacity="0.4" />
                </svg>
                <p>没有匹配的收藏</p>
                <span>试试调整筛选条件，或添加一条新的收藏</span>
                <button className="lv-btn lv-btn-soft" onClick={() => { setQuery(""); setChip("all"); setTag(null); }}>清除筛选</button>
              </div>
            ) : view === "grid" ? (
              <div className="lv-grid">
                {visible.map((b, i) => (
                  <article
                    key={b.id}
                    className={`lv-card${selected.has(b.id) ? " sel" : ""}`}
                    style={{ animationDelay: `${Math.min(i, 10) * 35}ms` }}
                    onClick={() => openDrawer(b)}
                  >
                    <div className="lv-cover">
                      {b.cover ? <img src={b.cover} alt="" /> : <Cover seed={seedOf(b)} />}
                      <button
                        className={`lv-check${selected.has(b.id) ? " on" : ""}`}
                        aria-label={selected.has(b.id) ? "取消选择" : "选择"}
                        onClick={(e) => { e.stopPropagation(); toggleSelect(b.id); }}
                      >
                        {selected.has(b.id) && <Icon name="check" size={11} />}
                      </button>
                      {b.unread && <span className="lv-unread-dot" title="未读" />}
                      {b.starred && <span className="lv-cover-star"><Icon name="star" size={12} fill /></span>}
                      <span className="lv-domchip"><Favicon domain={domainOf(b.url)} seed={seedOf(b)} size={16} />{domainOf(b.url)}</span>
                    </div>
                    <div className="lv-card-body">
                      <h3 className="lv-card-title">{b.title}</h3>
                      <p className="lv-card-desc">{b.ai_summary || b.description || b.url}</p>
                      <div className="lv-card-tags">
                        {b.tags.slice(0, 3).map((t) => <span key={t} className="lv-mini-tag">{t}</span>)}
                        {b.tags.length > 3 && <span className="lv-mini-tag">+{b.tags.length - 3}</span>}
                      </div>
                    </div>
                    <div className="lv-card-foot">
                      <span className="lv-date"><Icon name="clock" size={11} />{fmtDays(daysOf(b))}</span>
                      <div className="lv-card-acts">
                        <button className="lv-act" title="打开链接" onClick={(e) => { e.stopPropagation(); openLink(b); }}><Icon name="external" size={13} /></button>
                        <button className={`lv-act${b.starred ? " star-on" : ""}`} title={b.starred ? "取消收藏" : "收藏"} onClick={(e) => { e.stopPropagation(); toggleStar(b); }}><Icon name="star" size={13} fill={b.starred} /></button>
                        <button className="lv-act" title="归档" onClick={(e) => { e.stopPropagation(); archive(b, true); }}><Icon name="archive" size={13} /></button>
                        <button className="lv-act danger" title="删除" onClick={(e) => { e.stopPropagation(); removeWithUndo([b.id], "已删除 1 项"); }}><Icon name="trash" size={13} /></button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="lv-list">
                {visible.map((b, i) => (
                  <div key={b.id} className={`lv-row${selected.has(b.id) ? " sel" : ""}`} style={{ animationDelay: `${Math.min(i, 10) * 25}ms` }} onClick={() => openDrawer(b)}>
                    <button className={`lv-check inline${selected.has(b.id) ? " on" : ""}`} aria-label="选择" onClick={(e) => { e.stopPropagation(); toggleSelect(b.id); }}>
                      {selected.has(b.id) && <Icon name="check" size={11} />}
                    </button>
                    <div className="lv-row-cover">{b.cover ? <img src={b.cover} alt="" /> : <Cover seed={seedOf(b)} />}</div>
                    <div className="lv-row-main">
                      <span className="lv-row-title">{b.unread && <span className="lv-unread-dot inline" />}{b.title}{b.starred && <Icon name="star" size={11} fill className="lv-row-star" />}</span>
                      <span className="lv-row-dom"><Favicon domain={domainOf(b.url)} seed={seedOf(b)} size={13} />{domainOf(b.url)}</span>
                    </div>
                    <div className="lv-row-tags">{b.tags.slice(0, 2).map((t) => <span key={t} className="lv-mini-tag">{t}</span>)}</div>
                    <span className="lv-date">{fmtDays(daysOf(b))}</span>
                    <div className="lv-card-acts always">
                      <button className="lv-act" title="打开链接" onClick={(e) => { e.stopPropagation(); openLink(b); }}><Icon name="external" size={13} /></button>
                      <button className={`lv-act${b.starred ? " star-on" : ""}`} title="收藏" onClick={(e) => { e.stopPropagation(); toggleStar(b); }}><Icon name="star" size={13} fill={b.starred} /></button>
                      <button className="lv-act danger" title="删除" onClick={(e) => { e.stopPropagation(); removeWithUndo([b.id], "已删除 1 项"); }}><Icon name="trash" size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {selected.size > 0 && (
            <div className="lv-bulkbar">
              <span className="lv-bulk-n">已选 {selected.size} 项</span>
              <div className="lv-bulk-move">
                <button className="lv-btn lv-btn-soft sm" onClick={() => setMoveOpen(!moveOpen)}><Icon name="move" size={13} />移动到<Icon name="chevDown" size={11} /></button>
                {moveOpen && (
                  <div className="lv-move-menu">
                    {collections.map((c) => (
                      <button key={c.id} onClick={() => bulkMove(c)}><span className="lv-coldot" style={{ background: COLMETA[c.key]?.color ?? "#6c69f5" }} />{c.name}</button>
                    ))}
                  </div>
                )}
              </div>
              <button className="lv-btn lv-btn-soft sm" onClick={bulkArchive}><Icon name="archive" size={13} />归档</button>
              <button className="lv-btn lv-btn-danger sm" onClick={() => removeWithUndo([...selected], `已删除 ${selected.size} 项`)}><Icon name="trash" size={13} />删除</button>
              <button className="lv-btn lv-btn-ghost sm" onClick={() => setSelected(new Set())}>取消</button>
            </div>
          )}
        </main>
      </div>

      {drawer && (
        <>
          <div className="lv-drawer-sc" onClick={() => setDrawerId(null)} />
          <aside className="lv-drawer lv-scroll" aria-label="收藏详情">
            <div className="lv-d-head">
              <span className="lv-d-kicker">收藏详情 · {CLIP_MODE_LABEL[drawer.clip_mode as ClipMode] ?? drawer.clip_mode}</span>
              <button className="lv-iconbtn" onClick={() => setDrawerId(null)} aria-label="关闭详情"><Icon name="x" size={15} /></button>
            </div>
            <div className="lv-d-cover">{drawer.cover ? <img src={drawer.cover} alt="" /> : <Cover seed={seedOf(drawer)} />}</div>
            <h3 className="lv-d-title">{drawer.title}</h3>
            <div className="lv-d-url">
              <Favicon domain={domainOf(drawer.url)} seed={seedOf(drawer)} size={16} />
              <span className="lv-mono">{drawer.url}</span>
              <button className="lv-act" title="复制链接" onClick={() => { navigator.clipboard?.writeText(drawer.url); push("链接已复制", "copy", "ok"); }}><Icon name="copy" size={13} /></button>
            </div>
            {drawer.ai_summary && (
              <div className="lv-ai-card lv-d-ai">
                <span className="lv-ai-card-h"><Icon name="sparkles" size={12} />AI 摘要</span>
                <p>{drawer.ai_summary}</p>
              </div>
            )}
            <p className="lv-d-desc">{drawer.description}</p>
            <div className="lv-d-meta">
              <div><span>收藏于</span><b>{fmtDays(daysOf(drawer))}</b></div>
              <div><span>收藏夹</span><b>{collections.find((c) => c.id === drawer.folderId)?.name}</b></div>
              <div><span>状态</span><b>{drawer.archived ? "已归档" : drawer.unread ? "未读" : "已读"}</b></div>
              <div><span>存档</span><b>{drawer.snapshot ? "离线快照" : "元数据 + 封面"}</b></div>
            </div>
            <div className="lv-d-sec">
              <span className="lv-d-label"><Icon name="tag" size={12} />标签</span>
              <TagEditor tags={drawer.tags} onChange={async (tags) => merge(await api({ type: "update", id: drawer.id, patch: { tags } }))} />
            </div>
            <div className="lv-d-sec">
              <span className="lv-d-label"><Icon name="edit" size={12} />我的想法</span>
              <textarea
                className="lv-note-area"
                defaultValue={drawer.thoughts ?? ""}
                key={drawer.id}
                placeholder="写点什么…（保存到笔记正文）"
                onBlur={async (e) => merge(await api({ type: "update", id: drawer.id, patch: { thoughts: e.target.value } }))}
              />
            </div>
            {drawer.content && (
              <div className="lv-d-sec">
                <span className="lv-d-label"><Icon name="book" size={12} />剪藏内容</span>
                <pre className="lv-content-pre">{drawer.content.slice(0, 2000)}</pre>
              </div>
            )}
            <div className="lv-d-acts">
              <button className="lv-btn lv-btn-primary" onClick={() => openLink(drawer)}><Icon name="external" size={14} />打开链接</button>
              <button className="lv-btn lv-btn-soft" onClick={async () => { merge(await api({ type: "refetch", id: drawer.id })); push("元数据已重新抓取", "refresh", "ok"); }}><Icon name="refresh" size={14} />重新抓取</button>
              {drawer.snapshot && (
                <button className="lv-btn lv-btn-soft" onClick={() => api({ type: "openResource", id: drawer.snapshot!.slice(2) })}><Icon name="camera" size={14} />离线快照</button>
              )}
              <button className="lv-btn lv-btn-soft" onClick={() => api({ type: "openNote", id: drawer.id })}><Icon name="edit" size={14} />在 Joplin 中编辑</button>
              <button className="lv-btn lv-btn-soft" onClick={() => archive(drawer, !drawer.archived)}>
                <Icon name="archive" size={14} />{drawer.archived ? "取消归档" : "归档"}
              </button>
              <button className="lv-btn lv-btn-danger" onClick={() => removeWithUndo([drawer.id], "已删除 1 项")}><Icon name="trash" size={14} />删除</button>
            </div>
          </aside>
        </>
      )}

      {addOpen && (
        <AddModal
          collections={collections}
          onClose={() => setAddOpen(false)}
          onSaved={async (input) => {
            const b = await api({ type: "add", input });
            setItems((arr) => [b, ...arr]);
            setAddOpen(false);
            setCol("all");
            setChip("all");
            push(`已收藏到「${collections.find((c) => c.id === b.folderId)?.name}」`, "bookmark", "ok");
          }}
        />
      )}

      <Toasts toasts={toasts} dismiss={dismiss} />
    </div>
  );
}

function AddModal({ collections, onClose, onSaved }: {
  collections: Collection[];
  onClose: () => void;
  onSaved: (input: { url: string; title: string; collectionId: string; tags: string[]; thoughts: string; unread: boolean; starred: boolean }) => void;
}) {
  const [stage, setStage] = useState<"input" | "loading" | "ready">("input");
  const [url, setUrl] = useState("");
  const [err, setErr] = useState("");
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [cover, setCover] = useState("");
  const [colId, setColId] = useState(collections[0]?.id ?? "");
  const [tags, setTags] = useState<string[]>([]);
  const [thoughts, setThoughts] = useState("");
  const [busy, setBusy] = useState(false);
  const seed = (hashStr(url) % 90) + 13;

  const fetchMeta = async (manual = false) => {
    let u = url.trim();
    if (!u) { setErr("请输入要收藏的网页链接"); return; }
    if (!/^https?:\/\//i.test(u)) u = `https://${u}`;
    try { new URL(u); } catch { setErr("链接格式不正确，请检查后重试"); return; }
    setErr("");
    setUrl(u);
    if (manual) {
      setTitle(domainOf(u));
      setStage("ready");
      return;
    }
    setStage("loading");
    const r = await api({ type: "fetchMeta", url: u });
    if (r?.ok) {
      setTitle(r.title || domainOf(u));
      setDesc(r.description || "");
      setCover(r.cover || "");
      setStage("ready");
    } else {
      setErr("抓取失败：目标不可达或超时，可手动填写元数据");
      setStage("input");
    }
  };

  const save = () => {
    if (busy) return;
    setBusy(true);
    onSaved({ url, title: title.trim() || domainOf(url), collectionId: colId, tags, thoughts, unread: true, starred: false });
  };

  return (
    <div className="lv-modal-sc" onClick={onClose}>
      <div className="lv-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="添加收藏">
        <div className="lv-modal-head">
          <span className="lv-modal-title"><Icon name="bookmark" size={16} />添加收藏</span>
          <button className="lv-iconbtn" onClick={onClose} aria-label="关闭"><Icon name="x" size={15} /></button>
        </div>

        {stage !== "ready" ? (
          <>
            <div className="lv-urlrow">
              <div className={`lv-input-wrap${err ? " err" : ""}`}>
                <Icon name="link" size={14} />
                <input
                  value={url}
                  onChange={(e) => { setUrl(e.target.value); setErr(""); }}
                  onKeyDown={(e) => { if (e.key === "Enter") fetchMeta(); }}
                  placeholder="粘贴网页链接，如 https://example.com/article"
                  aria-label="网页链接"
                  autoFocus
                />
              </div>
              <button className="lv-btn lv-btn-primary" onClick={() => fetchMeta()} disabled={stage === "loading"}>
                {stage === "loading" ? <><span className="lv-spin" />抓取中…</> : <><Icon name="sparkles" size={14} />抓取</>}
              </button>
            </div>
            {err && <p className="lv-err" role="alert">{err}</p>}
            {stage === "loading" ? (
              <div className="lv-fetch-loading"><span className="lv-spin lg" />正在抓取页面元数据（标题 / 描述 / 封面图）…</div>
            ) : (
              <div className="lv-fetch-tips">
                <p><Icon name="check" size={12} />自动解析标题、描述与 og:image 封面</p>
                <p><Icon name="check" size={12} />AI 摘要与标签 + 离线快照，保存为 Joplin 笔记</p>
                <button className="lv-linklike" onClick={() => { if (!url.trim()) { setErr("请先输入链接"); return; } fetchMeta(true); }}>抓取失败？手动填写元数据</button>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="lv-fetch-preview">
              <div className="lv-fp-cover">{cover ? <img src={cover} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <Cover seed={seed} />}</div>
              <div className="lv-fp-meta">
                <span className="lv-fp-dom"><Favicon domain={domainOf(url)} seed={seed} size={14} />{domainOf(url)}</span>
                <span className="lv-fp-ok"><Icon name="check" size={12} />元数据就绪</span>
              </div>
            </div>
            <label className="lv-field"><span>标题</span><input className="lv-input" value={title} onChange={(e) => setTitle(e.target.value)} /></label>
            <label className="lv-field"><span>描述</span><textarea className="lv-input lv-ta" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
            <div className="lv-field-row">
              <label className="lv-field"><span>收藏夹</span>
                <select className="lv-select wide" value={colId} onChange={(e) => setColId(e.target.value)}>
                  {collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            </div>
            <div className="lv-field"><span>标签</span><TagEditor tags={tags} onChange={setTags} /></div>
            <label className="lv-field"><span>我的想法（选填）</span><textarea className="lv-input lv-ta" value={thoughts} onChange={(e) => setThoughts(e.target.value)} placeholder="留一句话给未来的自己。" /></label>
            <div className="lv-modal-acts">
              <button className="lv-btn lv-btn-ghost" onClick={onClose}>取消</button>
              <button className="lv-btn lv-btn-primary" onClick={save} disabled={busy}>
                {busy ? <><span className="lv-spin" />保存中…</> : <><Icon name="bookmark" size={14} />保存智能书签</>}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { createRoot } from "react-dom/client";
const el = document.getElementById("root");
if (el) createRoot(el).render(<App />);