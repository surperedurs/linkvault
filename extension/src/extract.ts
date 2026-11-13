export type ExtractMode = "smart" | "simple" | "full-md" | "full-html" | "selected" | "url";

export interface PagePayload {
  url: string;
  title: string;
  description: string;
  cover: string;
  text: string;
  markdown: string;
  html: string;
  selection: string;
}

export interface Region {
  x: number;
  y: number;
  width: number;
  height: number;
  dpr: number;
}

// Injected into the page via chrome.scripting.executeScript — must stay self-contained.
export function extractPage(mode: ExtractMode): PagePayload {
  const doc = document;
  const meta = (sel: string) => doc.querySelector(sel)?.getAttribute("content") ?? "";
  const abs = (u: string) => {
    if (!u) return "";
    try {
      return new URL(u, location.href).toString();
    } catch {
      return "";
    }
  };
  const title = meta('meta[property="og:title"]') || doc.title?.trim() || location.href;
  const description = meta('meta[name="description"]') || meta('meta[property="og:description"]');
  const cover = abs(meta('meta[property="og:image"]'));

  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "IFRAME", "SVG", "CANVAS", "VIDEO", "AUDIO"]);

  const inline = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return (node.textContent ?? "").replace(/\s+/g, " ");
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as Element;
    if (SKIP.has(el.tagName)) return "";
    const kids = () => [...el.childNodes].map(inline).join("");
    switch (el.tagName) {
      case "BR": return "\n";
      case "STRONG": case "B": return "**" + kids() + "**";
      case "EM": case "I": return "*" + kids() + "*";
      case "CODE": return "`" + (el.textContent ?? "") + "`";
      case "A": return "[" + kids() + "](" + abs(el.getAttribute("href") ?? "") + ")";
      case "IMG": return "![" + (el.getAttribute("alt") ?? "") + "](" + abs(el.getAttribute("src") ?? "") + ")";
      default: return kids();
    }
  };

  const block = (node: Node, listDepth = 0): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = (node.textContent ?? "").replace(/\s+/g, " ").trim();
      return t ? t + "\n\n" : "";
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as Element;
    if (SKIP.has(el.tagName)) return "";
    const kids = (d: number) => [...el.childNodes].map((n) => block(n, d)).join("");
    switch (el.tagName) {
      case "H1": case "H2": case "H3": case "H4": case "H5": case "H6":
        return "#".repeat(Number(el.tagName[1])) + " " + inline(el).trim() + "\n\n";
      case "P": return inline(el).trim() + "\n\n";
      case "PRE": return "```\n" + (el.textContent ?? "").replace(/\n$/, "") + "\n```\n\n";
      case "BLOCKQUOTE": return kids(listDepth).trim().split("\n").map((l) => "> " + l).join("\n") + "\n\n";
      case "HR": return "---\n\n";
      case "UL": case "OL": {
        let i = 0;
        return [...el.children].filter((c) => c.tagName === "LI").map((li) => {
          i++;
          const mark = el.tagName === "UL" ? "- " : `${i}. `;
          const body = [...li.childNodes].map((n) => block(n, listDepth + 1)).join("").trim();
          return "  ".repeat(listDepth) + mark + body.replace(/\n/g, "\n" + "  ".repeat(listDepth + 1));
        }).join("\n") + "\n\n";
      }
      case "TABLE": return [...el.querySelectorAll("tr")].map((tr) => "| " + [...tr.children].map((td) => inline(td).trim()).join(" | ") + " |").join("\n") + "\n\n";
      case "DIV": case "SECTION": case "ARTICLE": case "MAIN": case "BODY": case "HTML": case "FIGURE": case "DETAILS":
        return kids(listDepth);
      default: {
        const t = inline(el).trim();
        return t ? t + "\n\n" : "";
      }
    }
  };

  const bestContainer = (): Element => {
    const clone = doc.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("script,style,noscript,template,iframe,svg,nav,header,footer,aside,form").forEach((n) => n.remove());
    const candidates = [...clone.querySelectorAll("article,main,[role=main],.post,.article,.entry-content,#content")];
    let best: Element = clone;
    let bestScore = 0;
    for (const c of candidates) {
      const score = [...c.querySelectorAll("p")].reduce((s, p) => s + (p.textContent ?? "").trim().length, 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best === clone && bestScore === 0) {
      const ps = [...clone.querySelectorAll("p")].reduce((s, p) => s + (p.textContent ?? "").trim().length, 0);
      if (ps < 200) return doc.body;
    }
    return best;
  };

  const container = bestContainer();
  const text = [...container.querySelectorAll("p,li,h1,h2,h3")]
    .map((b) => (b.textContent ?? "").replace(/\s+/g, " ").trim())
    .filter((t) => t.length > 20)
    .join("\n")
    .slice(0, 12000);

  let markdown = "";
  if (mode === "simple") markdown = block(container).replace(/\n{3,}/g, "\n\n").trim().slice(0, 500000);
  if (mode === "full-md") markdown = block(doc.body).replace(/\n{3,}/g, "\n\n").trim().slice(0, 500000);

  let selection = "";
  if (mode === "selected") {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && sel.toString().trim()) {
      const frag = sel.getRangeAt(0).cloneContents();
      const holder = doc.createElement("div");
      holder.appendChild(frag);
      selection = (block(holder).trim() || sel.toString()).slice(0, 200000);
    }
  }

  const html = mode === "smart" || mode === "full-html"
    ? ("<!doctype html>\n" + doc.documentElement.outerHTML).slice(0, 2000000)
    : "";

  return { url: location.href, title, description, cover, text, markdown, html, selection };
}

// Injected overlay: drag a rectangle, Esc cancels. Resolves after the overlay is removed.
export function selectRegion(): Promise<Region | null> {
  return new Promise((resolve) => {
    const ov = document.createElement("div");
    ov.style.cssText = "position:fixed;inset:0;z-index:2147483647;cursor:crosshair;background:rgba(10,13,21,.35);";
    const box = document.createElement("div");
    box.style.cssText = "position:absolute;border:2px solid #6c69f5;background:rgba(108,105,245,.15);display:none;pointer-events:none;";
    const tip = document.createElement("div");
    tip.textContent = "拖拽框选截图区域 · Esc 取消";
    tip.style.cssText = "position:fixed;top:14px;left:50%;transform:translateX(-50%);background:#151b2b;color:#e9edf7;font:12px/1 'Segoe UI','Microsoft YaHei',sans-serif;padding:8px 12px;border-radius:8px;border:1px solid #243049;pointer-events:none;";
    ov.append(box, tip);
    document.documentElement.appendChild(ov);
    let sx = 0, sy = 0, dragging = false;
    const finish = (val: Region | null) => {
      window.removeEventListener("keydown", onKey);
      ov.remove();
      resolve(val);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish(null);
    };
    window.addEventListener("keydown", onKey);
    ov.addEventListener("mousedown", (e) => {
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      box.style.display = "block";
    });
    ov.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const x = Math.min(sx, e.clientX), y = Math.min(sy, e.clientY);
      const w = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - sy);
      box.style.left = x + "px";
      box.style.top = y + "px";
      box.style.width = w + "px";
      box.style.height = h + "px";
    });
    ov.addEventListener("mouseup", (e) => {
      const w = Math.abs(e.clientX - sx), h = Math.abs(e.clientY - sy);
      if (w < 8 || h < 8) return finish(null);
      finish({ x: Math.min(sx, e.clientX), y: Math.min(sy, e.clientY), width: w, height: h, dpr: window.devicePixelRatio || 1 });
    });
  });
}