export interface AiResult {
  summary: string;
  tags: string[];
  kind: "ai" | "extract";
}

export function buildAiPrompt(title: string, url: string, text: string): string {
  return [
    "你是书签摘要助手。阅读网页内容，返回严格 JSON（不要代码块）：",
    '{"summary": "120字以内的中文摘要，说明页面核心内容与价值", "tags": ["3-5个简短标签"]}',
    `标题：${title}`,
    `网址：${url}`,
    `内容：\n${text.slice(0, 6000)}`,
  ].join("\n");
}

export function parseAiResponse(raw: string): { summary: string; tags: string[] } | null {
  const cleaned = raw.replace(/```(?:json)?/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const obj = JSON.parse(cleaned.slice(start, end + 1));
    if (typeof obj.summary !== "string") return null;
    return {
      summary: obj.summary.slice(0, 300),
      tags: Array.isArray(obj.tags) ? obj.tags.map(String).slice(0, 6) : [],
    };
  } catch {
    return null;
  }
}

export function extractiveSummary(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  const sentences = clean.split(/(?<=[。！？.!?])\s*/).filter((s) => s.length > 8);
  let out = "";
  for (const s of sentences) {
    if (out.length + s.length > 160) break;
    out += (out ? " " : "") + s;
    if (out.length > 90) break;
  }
  return (out || clean).slice(0, 160);
}

export function fallbackTags(title: string): string[] {
  const tokens = title
    .split(/[\s\-—|·,:：()（）[\]【】/\\]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && t.length <= 12 && !/^\d+$/.test(t));
  return [...new Set(tokens)].slice(0, 3);
}

export async function callOpenAiCompatible(
  endpoint: string,
  key: string,
  model: string,
  prompt: string,
  timeoutMs = 25000
): Promise<{ summary: string; tags: string[] } | null> {
  const base = endpoint.replace(/\/+$/, "");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model,
        temperature: 0.3,
        messages: [{ role: "user", content: prompt }],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const raw = data.choices?.[0]?.message?.content ?? "";
    return parseAiResponse(raw);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
