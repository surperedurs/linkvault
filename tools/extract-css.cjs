const fs = require("fs");
const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error("usage: node extract-css.cjs <review-canvas.tsx> <out.css>");
  process.exit(1);
}
const src = fs.readFileSync(input, "utf8");
const start = src.indexOf("const CSS = `");
if (start < 0) throw new Error("CSS block not found");
const from = start + "const CSS = `".length;
const end = src.indexOf("`;", from);
if (end < 0) throw new Error("CSS end not found");
const css = src.slice(from, end);
fs.writeFileSync(output, css.trim() + "\n");
console.log("CSS_BYTES=" + Buffer.byteLength(css));