import * as http from "http";
import { AiResult, buildAiPrompt, callOpenAiCompatible, extractiveSummary, fallbackTags } from "shared/ai";
import { BRIDGE_PORT } from "shared/contract";

export interface BridgeConfig {
  token: string;
  aiProvider: string;
  aiEndpoint: string;
  aiKey: string;
  aiModel: string;
}

export interface AiInput {
  title: string;
  url: string;
  text: string;
}

export async function summarizeWith(cfg: BridgeConfig, input: AiInput): Promise<AiResult> {
  if (cfg.aiProvider === "openai" && cfg.aiKey) {
    const r = await callOpenAiCompatible(cfg.aiEndpoint, cfg.aiKey, cfg.aiModel, buildAiPrompt(input.title, input.url, input.text));
    if (r) return { ...r, kind: "ai" };
  }
  return { summary: extractiveSummary(input.text), tags: fallbackTags(input.title), kind: "extract" };
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, X-LV-Token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

export interface BridgeActions {
  openNote?: (id: string) => Promise<unknown>;
  showPanel?: () => Promise<unknown>;
}

// 测试与真机插件共存时可用 LV_BRIDGE_PORT 隔离端口
const PORT = Number(process.env.LV_BRIDGE_PORT || BRIDGE_PORT);

export function startBridge(getConfig: () => Promise<BridgeConfig>, actions: BridgeActions = {}): Promise<http.Server | null> {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const send = (code: number, obj: unknown) => {
        res.writeHead(code, { "Content-Type": "application/json", ...CORS });
        res.end(JSON.stringify(obj));
      };
      if (req.method === "OPTIONS") {
        res.writeHead(204, CORS);
        res.end();
        return;
      }
      const pathname = (req.url ?? "/").split("?")[0];
      if (pathname === "/ping") {
        send(200, { ok: true, service: "linkvault-bridge", port: PORT });
        return;
      }
      if (pathname === "/ai" && req.method === "POST") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
          try {
            const cfg = await getConfig();
            const token = req.headers["x-lv-token"];
            if (!cfg.token || token !== cfg.token) {
              send(401, { error: "unauthorized" });
              return;
            }
            const input = JSON.parse(body) as AiInput;
            send(200, await summarizeWith(cfg, input));
          } catch (e) {
            send(400, { error: String(e) });
          }
        });
        return;
      }
      if ((pathname === "/open" || pathname === "/panel") && req.method === "POST") {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", async () => {
          try {
            const cfg = await getConfig();
            const token = req.headers["x-lv-token"];
            if (!cfg.token || token !== cfg.token) {
              send(401, { error: "unauthorized" });
              return;
            }
            if (pathname === "/open") {
              const { id } = JSON.parse(body) as { id: string };
              await actions.openNote?.(id);
            } else {
              await actions.showPanel?.();
            }
            send(200, { ok: true });
          } catch (e) {
            send(400, { error: String(e) });
          }
        });
        return;
      }
      send(404, { error: "not found" });
    });
    server.on("error", () => resolve(null));
    server.listen(PORT, "127.0.0.1", () => resolve(server));
  });
}