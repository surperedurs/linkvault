import joplin, { SettingItemType } from "api";
import { Bookmark, WORKBENCH_MARKER } from "shared/contract";
import { BridgeConfig, startBridge, summarizeWith } from "./bridge";
import * as data from "./data";

async function aiConfig(): Promise<BridgeConfig> {
  const [aiProvider, aiEndpoint, aiKey, aiModel, token] = await Promise.all([
    joplin.settings.value("aiProvider"),
    joplin.settings.value("aiEndpoint"),
    joplin.settings.value("aiKey"),
    joplin.settings.value("aiModel"),
    joplin.settings.globalValue("api.token"),
  ]);
  return {
    token: String(token ?? ""),
    aiProvider: String(aiProvider ?? "off"),
    aiEndpoint: String(aiEndpoint ?? ""),
    aiKey: String(aiKey ?? ""),
    aiModel: String(aiModel ?? ""),
  };
}

interface SmartInput {
  url: string;
  title?: string;
  collectionId: string;
  tags: string[];
  thoughts?: string;
  unread: boolean;
  starred: boolean;
}

async function saveSmart(input: SmartInput): Promise<Bookmark> {
  let fetched: data.FetchedPage | null = null;
  try {
    fetched = await data.fetchPage(input.url);
  } catch {
    fetched = null;
  }
  const title = input.title?.trim() || fetched?.title || input.url;
  const ai = await summarizeWith(await aiConfig(), { title, url: input.url, text: fetched?.text ?? "" });
  let snapshot: string | undefined;
  if (fetched?.html) {
    try {
      const id = await data.attachResource(Buffer.from(fetched.html, "utf8"), `linkvault-snapshot-${Date.now()}.html`, "text/html");
      snapshot = ":/" + id;
    } catch {
      snapshot = undefined;
    }
  }
  const tags = ai.kind === "ai" ? [...new Set([...input.tags, ...ai.tags])] : input.tags;
  return data.addBookmark({
    url: input.url,
    title,
    description: fetched?.description || undefined,
    cover: fetched?.cover || undefined,
    tags,
    collectionId: input.collectionId,
    thoughts: input.thoughts,
    clip_mode: "smart",
    ai_summary: ai.summary || undefined,
    snapshot,
    content: fetched?.text || undefined,
    unread: input.unread,
    starred: input.starred,
  });
}

joplin.plugins.register({
  onStart: async () => {
    await joplin.settings.registerSection("linkvault", { label: "LinkVault 智能书签" });
    await joplin.settings.registerSettings({
      aiProvider: {
        value: "off",
        type: SettingItemType.String,
        section: "linkvault",
        public: true,
        label: "AI 服务",
        description: "用于智能书签的摘要与标签；关闭时仅生成内容摘要",
        options: { off: "关闭", openai: "OpenAI 兼容接口" },
      },
      aiEndpoint: { value: "https://api.openai.com/v1", type: SettingItemType.String, section: "linkvault", public: true, label: "AI 接口地址（不含 /chat/completions）" },
      aiKey: { value: "", type: SettingItemType.String, section: "linkvault", public: true, label: "AI API Key" },
      aiModel: { value: "gpt-4o-mini", type: SettingItemType.String, section: "linkvault", public: true, label: "AI 模型" },
      theme: { value: "dark", type: SettingItemType.String, section: "linkvault", public: true, label: "工作台主题", options: { dark: "深色", light: "浅色" } },
      defaultCollection: { value: "inbox", type: SettingItemType.String, section: "linkvault", public: true, label: "默认收藏夹 key" },
    });

    await data.ensureCollections();
    await data.ensureWorkbenchNote();

    const editors = joplin.views.editors;
    // 内嵌主编辑区：仅工作台笔记激活，普通笔记仍用原生编辑器，不被遮挡
    await editors.register("linkvault-workbench", {
      onActivationCheck: async (event) => {
        if (!event.noteId) return false;
        try {
          const n = await joplin.data.get(["notes", event.noteId], { fields: "body" });
          const active = String(n.body ?? "").includes(WORKBENCH_MARKER);
          if (active) await editors.postMessage(event.handle, { type: "refresh" });
          return active;
        } catch {
          return false;
        }
      },
      onSetup: async (view) => {
        // Joplin 以 innerHTML 注入片段，须用片段而非完整文档；占位在脚本挂载前提供加载提示
        await editors.setHtml(
          view,
          '<div id="root"><div style="padding:16px;font:13px system-ui;color:#8a8f98">LinkVault 正在加载…</div></div>'
        );
        await editors.addScript(view, "webview.js");
        await editors.onMessage(view, handleMessage);
        await editors.onUpdate(view, () => editors.postMessage(view, { type: "refresh" }));
      },
    });

    const openWorkbench = async () => {
      const note = await data.ensureWorkbenchNote();
      await joplin.commands.execute("openNote", note.id);
      setTimeout(() => joplin.commands.execute("showEditorPlugin").catch(() => {}), 250);
    };

    await joplin.commands.register({
      name: "linkvaultOpen",
      label: "打开 LinkVault 收藏库",
      execute: openWorkbench,
    });
    await joplin.views.toolbarButtons.create("linkvault-toolbar", "linkvaultOpen", "noteToolbar");
    await joplin.views.menuItems.create("linkvault-menu", "linkvaultOpen", "tools");

    await startBridge(aiConfig, {
      openNote: (id) => joplin.commands.execute("openNote", id),
      showPanel: openWorkbench,
    });
  },
});

async function handleMessage(msg: any) {
  switch (msg?.type) {
    case "init": {
      const [theme, defaultCollection, aiProvider] = await Promise.all([
        joplin.settings.value("theme"),
        joplin.settings.value("defaultCollection"),
        joplin.settings.value("aiProvider"),
      ]);
      return {
        collections: (await data.ensureCollections()).collections,
        bookmarks: await data.listBookmarks(),
        settings: { theme, defaultCollection, aiProvider },
      };
    }
    case "list":
      return data.listBookmarks();
    case "fetchMeta": {
      try {
        const p = await data.fetchPage(msg.url);
        return { ok: true, title: p.title, description: p.description, cover: p.cover };
      } catch (e) {
        return { ok: false, error: String(e) };
      }
    }
    case "refetch": {
      const cur = await data.getBookmark(msg.id);
      if (!cur) return null;
      try {
        const p = await data.fetchPage(cur.url);
        return data.updateBookmark(msg.id, { title: p.title, description: p.description, cover: p.cover });
      } catch {
        return cur;
      }
    }
    case "restore": {
      const b = msg.bookmark as Bookmark;
      return data.addBookmark({
        url: b.url,
        title: b.title,
        description: b.description,
        cover: b.cover,
        tags: b.tags,
        collectionId: b.folderId,
        thoughts: b.thoughts,
        clip_mode: b.clip_mode,
        ai_summary: b.ai_summary,
        snapshot: b.snapshot,
        content: b.content,
        unread: b.unread,
        starred: b.starred,
      });
    }
    case "add":
      return saveSmart(msg.input as SmartInput);
    case "update":
      return data.updateBookmark(msg.id, msg.patch);
    case "delete":
      await data.deleteBookmarks(msg.ids);
      return data.listBookmarks();
    case "move":
      await data.moveBookmarks(msg.ids, msg.folderId);
      return data.listBookmarks();
    case "tags":
      await data.bulkTags(msg.ids, msg.names, msg.mode);
      return data.listBookmarks();
    case "flags":
      await data.setFlags(msg.ids, msg.flags);
      return data.listBookmarks();
    case "openNote":
      await joplin.commands.execute("openNote", msg.id);
      return true;
    case "openResource":
      await joplin.commands.execute("openItem", msg.id);
      return true;
    case "openExternal":
      try {
        const { shell } = require("electron") as { shell: { openExternal: (u: string) => Promise<void> } };
        await shell.openExternal(msg.url);
      } catch {
        // webview fallback handles it
      }
      return true;
    case "settingsSet":
      await joplin.settings.setValue(msg.key, msg.value);
      return true;
    case "aiTest":
      return summarizeWith(await aiConfig(), {
        title: "LinkVault 连接测试",
        url: "https://example.com",
        text: "LinkVault 将网页保存为 Joplin 笔记，支持 AI 摘要、标签与离线快照。",
      });
    default:
      return null;
  }
}