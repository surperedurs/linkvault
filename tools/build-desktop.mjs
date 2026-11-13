import { build } from "esbuild";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

const alias = { shared: path.join(root, "shared"), api: path.join(root, "desktop/src/api.ts") };

await build({
  entryPoints: [path.join(root, "desktop/src/index.ts")],
  outfile: path.join(dist, "index.js"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  external: ["electron"],
  alias,
  logLevel: "warning",
});

await build({
  entryPoints: [path.join(root, "desktop/src/webview.tsx")],
  outfile: path.join(dist, "webview.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2020",
  loader: { ".css": "text" },
  alias,
  define: { "process.env.NODE_ENV": '"production"' },
  logLevel: "warning",
});

fs.copyFileSync(path.join(root, "desktop/src/manifest.json"), path.join(dist, "manifest.json"));

const icons = spawnSync(process.execPath, [path.join(root, "tools/make-icons.cjs"), path.join(dist, "icons")], { stdio: "inherit" });
if (icons.status !== 0) throw new Error("make-icons failed");

// Joplin 3.x 的 .jpl 是未压缩 tar（ustar），zip 会导致解包静默失败
function tarHeader(name, size) {
  const h = Buffer.alloc(512);
  h.write(name, 0, 100, "utf8");
  h.write("0000644\0", 100, 8);
  h.write("0000000\0", 108, 8);
  h.write("0000000\0", 116, 8);
  h.write(size.toString(8).padStart(11, "0") + "\0", 124, 12);
  h.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, "0") + "\0", 136, 12);
  h.write("        ", 148, 8);
  h.write("0", 156, 1);
  h.write("ustar\0", 257, 6);
  h.write("00", 263, 2);
  let sum = 0;
  for (const b of h) sum += b;
  h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8);
  return h;
}

function makeTar(files) {
  const chunks = [];
  for (const { name, buf } of files) {
    chunks.push(tarHeader(name, buf.length), buf);
    const pad = (512 - (buf.length % 512)) % 512;
    if (pad) chunks.push(Buffer.alloc(pad));
  }
  chunks.push(Buffer.alloc(1024));
  return Buffer.concat(chunks);
}

const entries = ["manifest.json", "index.js", "webview.js"].map((name) => ({ name, buf: fs.readFileSync(path.join(dist, name)) }));
for (const f of fs.readdirSync(path.join(dist, "icons"))) {
  entries.push({ name: `icons/${f}`, buf: fs.readFileSync(path.join(dist, "icons", f)) });
}
const jpl = makeTar(entries);
const jplPath = path.join(root, "LinkVault.jpl");
fs.writeFileSync(jplPath, jpl);

console.log(`BUILD_OK dist/index.js ${(fs.statSync(path.join(dist, "index.js")).size / 1024).toFixed(1)}KB · dist/webview.js ${(fs.statSync(path.join(dist, "webview.js")).size / 1024).toFixed(1)}KB · LinkVault.jpl ${(jpl.length / 1024).toFixed(1)}KB`);