import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist-extension");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

const alias = { shared: path.join(root, "shared") };

await build({
  entryPoints: [path.join(root, "extension/src/background.ts")],
  outfile: path.join(dist, "background.js"),
  bundle: true,
  platform: "browser",
  format: "esm",
  target: "chrome116",
  alias,
  logLevel: "warning",
});

await build({
  entryPoints: [path.join(root, "extension/src/popup.tsx")],
  outfile: path.join(dist, "popup.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "chrome116",
  loader: { ".css": "text" },
  alias,
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});

fs.copyFileSync(path.join(root, "extension/src/manifest.json"), path.join(dist, "manifest.json"));
fs.copyFileSync(path.join(root, "extension/src/popup.html"), path.join(dist, "popup.html"));

const icons = spawnSync(process.execPath, [path.join(root, "tools/make-icons.cjs"), path.join(dist, "icons")], { stdio: "inherit" });
if (icons.status !== 0) throw new Error("make-icons failed");

console.log(`EXT_BUILD_OK background.js ${(fs.statSync(path.join(dist, "background.js")).size / 1024).toFixed(1)}KB · popup.js ${(fs.statSync(path.join(dist, "popup.js")).size / 1024).toFixed(1)}KB → dist-extension/`);