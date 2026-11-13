const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x, y);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function inRoundRect(x, y, s, r) {
  if (x < 0 || y < 0 || x >= s || y >= s) return false;
  const cx = Math.min(Math.max(x, r), s - 1 - r);
  const cy = Math.min(Math.max(y, r), s - 1 - r);
  const dx = x - cx, dy = y - cy;
  return dx * dx + dy * dy <= r * r || (x >= r && x < s - r) || (y >= r && y < s - r);
}
function inBookmark(x, y, s) {
  const w = s * 0.42, x0 = (s - w) / 2, x1 = x0 + w;
  const y0 = s * 0.2, y1 = s * 0.8;
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const notch = (y1 - y) < (w / 2) - Math.abs(x - s / 2) ? false : true;
  return y < y1 - w * 0.28 || notch;
}

for (const size of [16, 32, 48, 128]) {
  const buf = png(size, (x, y) => {
    if (!inRoundRect(x, y, size, size * 0.22)) return [0, 0, 0, 0];
    if (inBookmark(x, y, size)) return [255, 255, 255, 255];
    const t = y / size;
    return [Math.round(108 + (84 - 108) * t), Math.round(105 + (80 - 105) * t), Math.round(245 + (216 - 245) * t), 255];
  });
  for (const dir of process.argv.slice(2)) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, size + ".png"), buf);
  }
}
console.log("ICONS_OK");