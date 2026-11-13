import { AiResult, buildAiPrompt, callOpenAiCompatible, extractiveSummary, fallbackTags } from "shared/ai";
import { BRIDGE_PORT } from "shared/contract";

export interface AiSettings {
  aiMode: "builtin" | "custom" | "off";
  aiEndpoint: string;
  aiKey: string;
  aiModel: string;
  token: string;
  bridgePort?: number;
}

export interface AiInput {
  title: string;
  url: string;
  text: string;
}

export async function resolveAi(s: AiSettings, input: AiInput): Promise<AiResult> {
  if (s.aiMode === "custom" && s.aiKey) {
    const r = await callOpenAiCompatible(s.aiEndpoint, s.aiKey, s.aiModel, buildAiPrompt(input.title, input.url, input.text));
    if (r) return { ...r, kind: "ai" };
  }
  if (s.aiMode === "builtin") {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(`http://127.0.0.1:${s.bridgePort || BRIDGE_PORT}/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-LV-Token": s.token },
        body: JSON.stringify(input),
        signal: ctrl.signal,
      });
      if (res.ok) {
        const r = (await res.json()) as Partial<AiResult>;
        if (typeof r.summary === "string") {
          return { summary: r.summary, tags: Array.isArray(r.tags) ? r.tags : [], kind: r.kind === "ai" ? "ai" : "extract" };
        }
      }
    } catch {
      // bridge unavailable → extractive fallback
    } finally {
      clearTimeout(timer);
    }
  }
  return { summary: extractiveSummary(input.text), tags: fallbackTags(input.title), kind: "extract" };
}