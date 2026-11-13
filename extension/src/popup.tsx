import { useEffect, useRef, useState } from "react";
import CSS from "../../shared/lv.css";
import { DEFAULT_COLLECTIONS, clipBlockReason, domainOf } from "shared/contract";
import { ExtSettings, SaveResult } from "./background";

const ICONS = {
  x: <path d="M18 6 6 18M6 6l12 12" />,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m4 12.5 5 5L20 6.5" />,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10 2.1 2.1M19.1 4.9 17 7m-10 10-2.1 2.1" /></>,
  arrowLeft: <path d="M19 12H5m6-7-7 7 7 7" />,
  arrowUpRight: <path d="M7 17 17 7M9 7h8v8" />,
  sparkles: <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3ZM19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9L19 15Z" />,
  bolt: <path d="M13 2 4 14h6l-1 8 9-12h-6l1-8Z" />,
  camera: <><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13.5" r="3.5" /></>,
  tag: <><path d="M3 11V4a1 1 0 0 1 1-1h7l10 10-8 8L3 11Z" /><circle cx="8" cy="8" r="1.4" /></>,
  book: <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5v14ZM4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />,
  star: <path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6-5.4-2.9-5.4 2.9 1.1-6L3.2 9.4l6.1-.8L12 3Z" />,
  external: <path d="M14 4h6v6M20 4 11 13M18 13v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h6" />,
  link: <><path d="M10 14a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" /><path d="M14 10a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" /></>,
  wifi: <><path d="M2 9c5.5-5 14.5-5 20 0M5.5 12.5c3.5-3.2 9.5-3.2 13 0M9 16c1.8-1.6 4.2-1.6 6 0" /><circle cx="12" cy="19" r="1.2" /></>,
  alert: <><path d="M12 3 2.5 20h19L12 3Z" /><path d="M12 9.5v4.5m0 3v.01" /></>,
  keyboard: <><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9 14h6" /></>,
  reader: <path d="M12 6c-2-1.5-4.5-2-8-2v14c3.5 0 6 .5 8 2 2-1.5 4.5-2 8-2V4c-3.5 0-6 .5-8 2Zm0 0v14" />,
  mdown: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M7 15V9l3 3 3-3v6M17 9v6m0 0-2-2m2 2 2-2" /></>,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.5 3 14 0 18-3-4-3-14.5 0-18Z" /></>,
  scissors: <><circle cx="6" cy="6" r="2.5" /><circle cx="6" cy="18" r="2.5" /><path d="M8 7.5 20 18M8 16.5 20 6" /></>,
  mdoc: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>,
} as const;

type IconName = keyof typeof ICONS;

function Icon({ name, size = 16, fill = false, className }: { name: IconName; size?: number; fill?: boolean; className?: string }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth={fill ? 0 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function Logo({ size = 26 }: { size?: number }) {
  const uid = useRef(`lv${Math.random().toString(36).slice(2, 8)}`).current;
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <defs>
        <linearGradient id={`lg${uid}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7a77ff" />
          <stop offset="1" stopColor="#4f46e5" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="9" fill={`url(#lg${uid})`} />
      <path d="M11 7.5h10a1 1 0 0 1 1 1V25l-6-3.6L10 25V8.5a1 1 0 0 1 1-1Z" fill="#fff" opacity="0.94" />
      <circle cx="22.5" cy="9.5" r="3.4" fill="#f6b95c" stroke="#4f46e5" strokeWidth="1.4" />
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

function Check({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={on} className={`lv-check2${on ? " on" : ""}`} onClick={() => onChange(!on)}>
      <span className="lv-check2-box">{on && <Icon name="check" size={11} />}</span>
      {label}
    </button>
  );
}

const CLIP_MODES: { id: string; name: string; icon: IconName; desc: string }[] = [
  { id: "simple", name: "简易正文", icon: "reader", desc: "Readability 提取正文，去除导航、广告与脚本，最适合稍后阅读。" },
  { id: "fullmd", name: "完整网页 · Markdown", icon: "mdown", desc: "完整页面转换为 Markdown，保留代码块、表格与图片引用。" },
  { id: "full", name: "完整网页 · HTML", icon: "globe", desc: "完整 HTML 与页面资源打包存档，离线可读。" },
  { id: "selected", name: "选中内容", icon: "scissors", desc: "仅保存页面上选中的文字，作为笔记正文。" },
  { id: "shot", name: "框选截图", icon: "camera", desc: "拖拽框选区域，捕获为 PNG 存入 Joplin 资源。" },
  { id: "url", name: "仅存网址", icon: "link", desc: "只保存 URL 与元数据，在收藏库中生成卡片。" },
];

const send = (m: unknown): Promise<any> => chrome.runtime.sendMessage(m);

const PU_OVERRIDE = `
html,body{margin:0;padding:0}
.lv-pu-root{width:400px;height:600px;position:relative;overflow:hidden;background:var(--bg1);font-family:"Segoe UI","Microsoft YaHei","PingFang SC",system-ui,sans-serif;font-size:13px;line-height:1.5}
.lv-pu-root *,.lv-pu-root *::before,.lv-pu-root *::after{box-sizing:border-box;margin:0;padding:0}
.lv-pu-root :where(button){font:inherit;color:inherit;background:none;border:none;cursor:pointer}
.lv-pu-root :where(input,select,textarea){font:inherit;color:inherit}
.lv-pu-root :focus-visible{outline:2px solid var(--pri2);outline-offset:2px;border-radius:4px}
.lv-pu-root .lv-popup{position:static;width:100%;height:100%;max-height:none;border:none;border-radius:0;box-shadow:none;animation:none}
.lv-pu-root .lv-loading{height:100%;display:flex;align-items:center;justify-content:center;gap:9px;color:var(--tx2);font-size:12px}
`;

interface RecentItem { id: string; title: string; domain: string; col: string; time: string; seed: number }

export default function Popup() {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<ExtSettings | null>(null);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [view, setView] = useState<"main" | "settings">("main");
  const [connected, setConnected] = useState(false);
  const [collections, setCollections] = useState<Record<string, string> | null>(null);
  const [colList, setColList] = useState<{ key: string; name: string; folderId: string }[] | null>(null);
  const [pageUrl, setPageUrl] = useState("");
  const [tabUrl, setTabUrl] = useState("");
  const [title, setTitle] = useState("");
  const [colKey, setColKey] = useState("inbox");
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState("");
  const [note, setNote] = useState("");
  const [readLater, setReadLater] = useState(true);
  const [star, setStar] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [job, setJob] = useState<{ kind: "smart" | "clip"; modeId?: string; modeName?: string; steps: string[] } | null>(null);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<(SaveResult & { modeId: string; kind: "smart" | "clip" }) | null>(null);
  const [recent, setRecent] = useState<RecentItem[]>([]);
  const [flash, setFlash] = useState("");
  const [err, setErr] = useState("");
  const [retrying, setRetrying] = useState(false);
  const flashTimer = useRef(0);

  const flashMsg = (msg: string) => {
    setFlash(msg);
    window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => setFlash(""), 2600);
  };

  const init = async () => {
    const r = await send({ type: "init" });
    if (!r?.ok) return;
    setSettings(r.settings);
    setTheme(r.settings.theme === "dark" ? "dark" : "light");
    setConnected(!!r.connected);
    setCollections(r.collections ?? null);
    setColList(r.collectionList ?? null);
    const opts = r.collectionList ?? DEFAULT_COLLECTIONS;
    const def = r.settings.defaultCollection || "inbox";
    setColKey(opts.some((c: { key: string }) => c.key === def) ? def : "inbox");
    setRecent(r.recent ?? []);
    // 预览与可剪藏判定共用同一来源，避免「预览是 http 却报无法剪藏」的不一致
    setTabUrl(r.tabUrl ?? "");
    setPageUrl(r.page?.url || r.tabUrl || "");
    setTitle(r.page?.title || "");
    setReady(true);
    if (r.connected && r.settings.aiMode !== "off") {
      const sg = await send({ type: "suggest" });
      if (sg?.ok) setSuggestions(sg.tags ?? []);
    }
  };

  useEffect(() => {
    init();
    const onMsg = (m: any) => {
      if (m?.type === "progress") {
        setJob((j) => (j ? { ...j, steps: m.steps } : j));
        setStep(m.step);
      }
    };
    chrome.runtime.onMessage.addListener(onMsg);
    return () => chrome.runtime.onMessage.removeListener(onMsg);
  }, []);

  const patch = (p: Partial<ExtSettings>) => {
    setSettings((s) => (s ? { ...s, ...p } : s));
    send({ type: "settingsSet", patch: p });
  };

  const addTag = (t: string) => {
    const v = t.trim().replace(/[,，]$/, "");
    if (v && !tags.includes(v)) setTags([...tags, v]);
    setTagInput("");
  };

  const startSave = async (mode: string) => {
    if (!connected || !clippable || job) return;
    setDone(null);
    setErr("");
    const m = CLIP_MODES.find((x) => x.id === mode);
    setJob({ kind: mode === "smart" ? "smart" : "clip", modeId: mode, modeName: m?.name, steps: [] });
    setStep(0);
    const r: SaveResult = await send({ type: "save", mode, form: { title, collectionKey: colKey, tags, thoughts: note, readLater, star } });
    setJob(null);
    if (r?.ok) {
      setDone({ ...r, modeId: mode, kind: mode === "smart" ? "smart" : "clip" });
      const rc = await send({ type: "recent" });
      setRecent(rc?.recent ?? []);
    } else if (!r?.cancelled) {
      setErr(r?.error ?? "保存失败，请重试");
    }
  };

  const retry = async () => {
    setRetrying(true);
    const r = await send({ type: "ping" });
    setRetrying(false);
    setConnected(!!r?.connected);
    if (r?.connected) {
      flashMsg("已重新连接到 Joplin");
      init();
    } else {
      setErr("仍无法连接：请确认 Joplin 已启动并启用剪藏服务");
    }
  };

  const testConn = async () => {
    flashMsg("连接测试中…");
    const r = await send({ type: "ping" });
    setConnected(!!r?.connected);
    flashMsg(r?.connected ? "连接正常 · Joplin REST API 可达" : "连接失败：请检查地址与 Token");
  };

  const openPanel = async () => {
    const r = await send({ type: "openPanel" });
    if (r?.ok) flashMsg("已在 Joplin 中打开 LinkVault 工作台");
    else setErr(r?.error ?? "无法打开桌面工作台");
  };

  const colOptions = colList ?? DEFAULT_COLLECTIONS;
  const colName = colOptions.find((c) => c.key === colKey)?.name ?? "收件箱";
  const doneColName = done?.bookmark
    ? colOptions.find((c) => collections?.[c.key] === done.bookmark!.folderId)?.name ?? colName
    : colName;
  const doneMode = done?.modeId ? CLIP_MODES.find((m) => m.id === done.modeId) : null;
  const aiMode = settings?.aiMode ?? "builtin";
  const currentUrl = pageUrl || tabUrl;
  const blockReason = clipBlockReason(currentUrl);
  const clippable = !blockReason;
  const snapshotMeta = done?.snapshotInfo
    || (done?.modeId === "url" ? "URL + 元数据 · 无正文" : "剪藏正文已存入笔记内容");

  if (!ready || !settings) {
    return (
      <div className="lv-app lv-pu-root" data-theme={theme}>
        <style>{PU_OVERRIDE + CSS}</style>
        <div className="lv-loading"><span className="lv-spin" />正在连接 Joplin…</div>
      </div>
    );
  }

  return (
    <div className="lv-app lv-pu-root" data-theme={theme}>
      <style>{PU_OVERRIDE + CSS}</style>
      <div className="lv-popup" role="dialog" aria-label="LinkVault 浏览器扩展">
        {view === "settings" ? (
          <>
            <div className="lv-pu-head">
              <button className="lv-iconbtn" onClick={() => setView("main")} aria-label="返回"><Icon name="arrowLeft" size={15} /></button>
              <span className="lv-pu-name">扩展设置</span>
              <span className="lv-ver">v1.1.0</span>
            </div>
            <div className="lv-set-body lv-scroll">
              <div className="lv-set-sec">Joplin 连接</div>
              <label className="lv-field"><span>服务地址</span><input className="lv-input lv-mono" value={settings.restUrl} onChange={(e) => patch({ restUrl: e.target.value })} /></label>
              <label className="lv-field"><span>API Token</span>
                <div className="lv-token-row">
                  <input className="lv-input lv-mono" type="password" value={settings.token} placeholder="Joplin「选项 → 剪藏服务」中的 Token" onChange={(e) => patch({ token: e.target.value })} />
                  <button className="lv-btn lv-btn-soft sm" onClick={() => flashMsg("请在 Joplin「选项 → 剪藏服务」复制 Token 粘贴到左侧输入框")}>重新授权</button>
                </div>
              </label>
              <button className="lv-btn lv-btn-soft wide-btn" onClick={testConn}><Icon name="wifi" size={14} />测试连接</button>
              {flash && <p className="lv-set-flash"><Icon name="check" size={12} />{flash}</p>}
              <div className="lv-set-sec">AI 服务</div>
              <label className="lv-field"><span>摘要与标签来源</span>
                <select className="lv-select wide" value={aiMode} onChange={(e) => patch({ aiMode: e.target.value as ExtSettings["aiMode"] })}>
                  <option value="builtin">内置 AI 摘要（推荐）</option>
                  <option value="custom">自定义 API</option>
                  <option value="off">关闭 AI</option>
                </select>
              </label>
              {aiMode === "custom" && (
                <>
                  <label className="lv-field"><span>API Endpoint</span><input className="lv-input lv-mono" value={settings.aiEndpoint} placeholder="https://api.example.com/v1" onChange={(e) => patch({ aiEndpoint: e.target.value })} /></label>
                  <label className="lv-field"><span>API Key</span><input className="lv-input lv-mono" type="password" value={settings.aiKey} onChange={(e) => patch({ aiKey: e.target.value })} /></label>
                  <label className="lv-field"><span>模型</span><input className="lv-input lv-mono" value={settings.aiModel} onChange={(e) => patch({ aiModel: e.target.value })} /></label>
                </>
              )}
              <p className="lv-set-note">{aiMode === "off" ? "AI 已关闭：仅保存内容摘要，正文和图片仍会保存。" : aiMode === "builtin" ? "内置模式经桌面插件 AI 桥（127.0.0.1:41185）处理；桌面端未配置 AI 时自动降级为内容摘要。" : "AI 仅处理页面文本；摘要与标签写入笔记 frontmatter，可随 E2EE 同步。"}</p>
              <div className="lv-set-sec">偏好</div>
              <label className="lv-field"><span>默认收藏夹</span>
                <select className="lv-select wide" value={settings.defaultCollection} onChange={(e) => patch({ defaultCollection: e.target.value })}>
                  {colOptions.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                </select>
              </label>
              <div className="lv-set-row"><span>popup 主题</span>
                <div className="lv-seg">
                  <button className={theme === "light" ? "on" : ""} onClick={() => { setTheme("light"); patch({ theme: "light" }); }}>浅色</button>
                  <button className={theme === "dark" ? "on" : ""} onClick={() => { setTheme("dark"); patch({ theme: "dark" }); }}>深色</button>
                </div>
              </div>
              <div className="lv-set-row"><span>快捷键</span><span className="lv-kbd">Alt + Shift + J</span></div>
              <p className="lv-set-note">扩展仅在本机与 Joplin 通信（127.0.0.1:41184），不经过任何第三方服务器。</p>
            </div>
          </>
        ) : (
          <>
            <div className="lv-pu-head">
              <Logo size={27} />
              <div className="lv-pu-id">
                <div className="lv-pu-idrow"><span className="lv-pu-name">LinkVault Clipper</span><span className="lv-pu-badge">AI 增强</span></div>
                <span className="lv-pu-sub">智能书签 · Joplin 互通版</span>
              </div>
              <button className="lv-iconbtn" onClick={() => setView("settings")} aria-label="扩展设置"><Icon name="settings" size={14} /></button>
              <button className="lv-iconbtn" onClick={openPanel} aria-label="打开桌面工作台" title="打开 LinkVault 桌面工作台"><Icon name="arrowUpRight" size={14} /></button>
            </div>
            <div className={`lv-pu-conn${connected ? "" : " off"}`}>
              <span className="dot" />
              {connected ? "已连接 Joplin 桌面端" : "未连接 Joplin 桌面端"}
              {connected ? <span className="lv-mono lv-pu-port">{settings.restUrl.replace(/^https?:\/\//, "")}</span> : (
                <button onClick={retry} disabled={retrying}>{retrying ? "连接中…" : "重试"}</button>
              )}
            </div>
            {flash && <div className="lv-banner ok"><Icon name="check" size={14} /><div><b>{flash}</b></div></div>}
            {err && <div className="lv-banner warn"><Icon name="alert" size={14} /><div><b>{err}</b></div></div>}
            {!connected && (
              <div className="lv-banner warn">
                <Icon name="alert" size={14} />
                <div>
                  <b>无法写入 Joplin</b>
                  <span>请启动 Joplin 桌面端，并在「选项 → 剪藏服务」中启用 API。</span>
                </div>
              </div>
            )}
            {!clippable && (
              <div className="lv-banner warn" role="alert">
                <Icon name="alert" size={14} />
                <div>
                  <b>此页面无法剪藏</b>
                  <span>{blockReason}</span>
                </div>
              </div>
            )}

            <div className="lv-pu-body lv-scroll">
              {done ? (
                <div className="lv-done2">
                  <span className="lv-done2-check"><Icon name="check" size={20} /></span>
                  <b>已保存到「{doneColName}」</b>
                  <span className="lv-done2-title">{done.bookmark?.title}</span>
                  <div className="lv-ai-card">
                    <span className="lv-ai-card-h">
                      <Icon name={done.kind === "smart" ? "sparkles" : doneMode?.icon || "mdoc"} size={12} />
                      {done.kind === "smart" ? (done.aiKind === "ai" ? "AI 摘要" : "内容摘要") : doneMode?.name}
                    </span>
                    <p>{done.summary || done.bookmark?.description || done.bookmark?.title}</p>
                  </div>
                  <div className="lv-done2-meta">
                    <span><Icon name={done.modeId === "shot" || done.kind === "smart" ? "camera" : "mdoc"} size={11} />{snapshotMeta}</span>
                    <span><Icon name="tag" size={11} />{done.bookmark?.tags.length ? done.bookmark.tags.join(" · ") : "无标签"}</span>
                    {readLater && <span><Icon name="book" size={11} />稍后阅读</span>}
                    {star && <span><Icon name="star" size={11} />已加星标</span>}
                  </div>
                  {note.trim() && <span className="lv-done2-note">“{note.trim()}”</span>}
                  <div className="lv-done2-acts">
                    <button className="lv-btn lv-btn-soft sm" onClick={async () => {
                      const r = await send({ type: "openNote", id: done.bookmark?.id });
                      if (r?.ok) flashMsg("已在 Joplin 中打开笔记");
                      else setErr(r?.error ?? "无法打开笔记");
                    }}><Icon name="external" size={12} />查看笔记</button>
                    <button className="lv-btn lv-btn-primary sm" onClick={() => { setDone(null); setErr(""); }}><Icon name="plus" size={12} />继续剪藏</button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="lv-pu-preview">
                    <span className="lv-pu-dom"><Favicon domain={domainOf(currentUrl)} seed={7} size={14} />{currentUrl || "当前标签页"}</span>
                    <div className="lv-pu-ptitle">{title || (clippable ? "未命名页面" : "不支持的页面")}</div>
                  </div>

                  <label className="lv-flabel" htmlFor="lv-pu-title">标题</label>
                  <input id="lv-pu-title" className="lv-input" value={title} onChange={(e) => setTitle(e.target.value)} />

                  <label className="lv-flabel" htmlFor="lv-pu-col">保存到</label>
                  <select id="lv-pu-col" className="lv-select wide" value={colKey} onChange={(e) => setColKey(e.target.value)}>
                    {colOptions.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
                  </select>

                  <span className="lv-flabel">标签</span>
                  <div className="lv-tag-edit">
                    {tags.map((t) => (
                      <span key={t} className="lv-mini-tag ed">{t}<button onClick={() => setTags(tags.filter((x) => x !== t))} aria-label={`移除标签 ${t}`}><Icon name="x" size={10} /></button></span>
                    ))}
                    <input
                      value={tagInput}
                      placeholder="输入标签，回车添加"
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(tagInput); } }}
                      onBlur={() => addTag(tagInput)}
                      aria-label="添加标签"
                    />
                  </div>
                  {aiMode !== "off" && suggestions.filter((s) => !tags.includes(s)).length > 0 && (
                    <div className="lv-ai-row">
                      <span><Icon name="sparkles" size={11} />AI 建议</span>
                      {suggestions.filter((s) => !tags.includes(s)).map((s) => (
                        <button key={s} onClick={() => addTag(s)}>+ {s}</button>
                      ))}
                    </div>
                  )}

                  <label className="lv-flabel" htmlFor="lv-pu-note">我的想法<span>选填</span></label>
                  <textarea id="lv-pu-note" className="lv-note-area" value={note} onChange={(e) => setNote(e.target.value)} placeholder="留一句话给未来的自己。" />

                  <div className="lv-checks">
                    <Check on={readLater} onChange={setReadLater} label="稍后阅读" />
                    <Check on={star} onChange={setStar} label="加入星标" />
                  </div>

                  {job ? (
                    <div className="lv-progress" aria-live="polite">
                      <span className="lv-progress-h"><span className="lv-spin" />{job.kind === "smart" ? "正在保存智能书签…" : `正在剪藏 · ${job.modeName}…`}</span>
                      {job.steps.map((s, i) => (
                        <span key={s} className={`lv-step${i < step ? " done" : i === step ? " on" : ""}`}>
                          {i < step ? <Icon name="check" size={11} /> : i === step ? <span className="lv-spin" /> : <span className="lv-step-dot" />}
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <button className="lv-cta" onClick={() => startSave("smart")} disabled={!connected || !clippable}>
                      <Icon name="bolt" size={22} fill className="lv-cta-bolt" />
                      <span className="lv-cta-tx">
                        <b>一键保存智能书签（推荐）</b>
                        <span>{aiMode === "off" ? "内容摘要 + 离线内容快照 + Joplin 笔记" : "AI 摘要与标签 + 离线内容快照 + Joplin 笔记"}</span>
                      </span>
                    </button>
                  )}
                  <p className="lv-cta-note">{aiMode === "off" ? "AI 已关闭：仅保存内容摘要，正文和图片仍会保存。" : "未配置 AI 时仅保存内容摘要，正文和图片仍会保存。"}</p>

                  <div className="lv-divider">Joplin 经典剪藏模式</div>
                  <div className="lv-clips">
                    {CLIP_MODES.map((m) => (
                      <button key={m.id} className="lv-clip" onClick={() => startSave(m.id)} disabled={!connected || !clippable || !!job} title={m.desc}>
                        <Icon name={m.icon} size={13} />{m.name}
                      </button>
                    ))}
                  </div>

                  <div className="lv-recent">
                    <span className="lv-recent-label">最近收藏</span>
                    {recent.slice(0, 2).map((r) => (
                      <div key={r.id} className="lv-recent-item">
                        <Favicon domain={r.domain} seed={r.seed} size={15} />
                        <span className="lv-recent-title">{r.title}</span>
                        <span className="lv-recent-time">{r.time}</span>
                      </div>
                    ))}
                    {recent.length === 0 && <span className="lv-recent-time">还没有收藏，先保存一条吧</span>}
                  </div>
                </>
              )}
            </div>

            <div className="lv-pu-foot">
              <span className="lv-pu-kbd"><Icon name="keyboard" size={12} />快捷键 Alt+Shift+J</span>
              <button className="lv-pu-link" onClick={openPanel}>进入 LinkVault 工作台<Icon name="arrowUpRight" size={12} /></button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

import { createRoot } from "react-dom/client";
const el = document.getElementById("root");
if (el) createRoot(el).render(<Popup />);