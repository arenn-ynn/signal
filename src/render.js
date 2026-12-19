// Rendering helpers: procedural textures, pixel primitives, glyphs, and the fisheye/dither/grain post pass.
export const TILE = 12;
export const VW = 384, VH = 216;
export const C = {
  bg: '#171619', deep: '#100F12', surf: '#242226', grey: '#77747A', hi: '#E4E0E6',
  red: '#762F42', redhi: '#a8405a', dark: '#3a383d', mid: '#4d4a51', light: '#9b979f'
};

export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash2(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

function mk(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }
export { mk as makeCanvas };

// ---------- pixel primitives ----------
export function rect(ctx, x, y, w, h, col) { ctx.fillStyle = col; ctx.fillRect(x | 0, y | 0, w | 0, h | 0); }
// filled disc by scanlines (crisp, no anti-aliasing)
export function disc(ctx, cx, cy, r, col) {
  ctx.fillStyle = col; cx |= 0; cy |= 0; r |= 0;
  for (let dy = -r; dy <= r; dy++) { const w = Math.floor(Math.sqrt(r * r - dy * dy + 0.5)); ctx.fillRect(cx - w, cy + dy, w * 2 + 1, 1); }
}
// ring of 1px dots
export function ring(ctx, cx, cy, r, col, step = 1) {
  ctx.fillStyle = col; if (r < 1) return;
  const n = Math.max(12, Math.ceil(r * 6.2832 / step));
  for (let i = 0; i < n; i++) { const a = i / n * 6.2832; ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1); }
}

// ---------- glyphs (7x7) ----------
const G = [
  ['..###..', '.#...#.', '#.....#', '#..#..#', '#.....#', '.#...#.', '..###..'],
  ['...#...', '..#.#..', '..#.#..', '.#...#.', '.#.#.#.', '#.....#', '#######'],
  ['#######', '#.....#', '#.....#', '#..#..#', '#.....#', '#.....#', '#######'],
  ['#.....#', '.#...#.', '..#.#..', '...#...', '..#.#..', '.#...#.', '#.....#'],
  ['.#.#.#.', '.#.#.#.', '.#.#.#.', '.#.#.#.', '.#.#.#.', '.#.#.#.', '.#.#.#.'],
];
export const GLYPH_COUNT = G.length;
export function glyph(ctx, id, cx, cy, col, s = 1) {
  const g = G[id]; ctx.fillStyle = col;
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (g[y][x] === '#') ctx.fillRect((cx - 3 * s + x * s) | 0, (cy - 3 * s + y * s) | 0, s, s);
}

// 3x5 pixel digits for in-world numerals
const D = ['###,#.#,#.#,#.#,###', '.#.,##.,.#.,.#.,###', '###,..#,###,#..,###', '###,..#,###,..#,###', '#.#,#.#,###,..#,..#', '###,#..,###,..#,###', '###,#..,###,#.#,###', '###,..#,..#,..#,..#', '###,#.#,###,#.#,###', '###,#.#,###,..#,###'];
export function digits(ctx, str, x, y, col, s = 1) {
  ctx.fillStyle = col; let ox = x;
  for (const ch of String(str)) {
    if (ch >= '0' && ch <= '9') { const rows = D[+ch].split(','); for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) if (rows[r][c] === '#') ctx.fillRect(ox + c * s, y + r * s, s, s); }
    ox += 4 * s;
  }
}

// ---------- tile textures ----------
const R = rng(20251219);
function noisyFill(ctx, x0, y0, w, h, base, amp) {
  const b = [parseInt(base.slice(1, 3), 16), parseInt(base.slice(3, 5), 16), parseInt(base.slice(5, 7), 16)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = (R() - 0.5) * 2 * amp;
    ctx.fillStyle = `rgb(${Math.max(0, b[0] + n) | 0},${Math.max(0, b[1] + n) | 0},${Math.max(0, b[2] + n * 1.05) | 0})`;
    ctx.fillRect(x0 + x, y0 + y, 1, 1);
  }
}
function wallTile(variant) {
  const [c, x] = mk(TILE, TILE);
  noisyFill(x, 0, 0, TILE, TILE, '#77747A', 13);
  rect(x, 0, 0, TILE, 1, '#a39fa8'); rect(x, 0, 0, 1, TILE, '#a39fa8');
  rect(x, 0, TILE - 1, TILE, 1, '#46434a'); rect(x, TILE - 1, 0, 1, TILE, '#46434a');
  if (variant === 1) { rect(x, 1, 5, TILE - 2, 1, '#4d4a51'); rect(x, 3, 1, 1, 4, '#4d4a51'); rect(x, 8, 6, 1, 5, '#4d4a51'); }
  if (variant === 2) { [[2, 2], [8, 2], [2, 8], [8, 8]].forEach(([a, b]) => rect(x, a, b, 2, 2, '#46434a')); }
  if (variant === 3) {
    ring(x, 5.5, 5.5, 3.6, '#2d2b31'); ring(x, 5.5, 5.5, 3.0, '#2d2b31');
    for (let i = -2; i <= 2; i++) { rect(x, 5 + i, 5 + i, 1, 1, '#2d2b31'); rect(x, 5 - i, 5 + i, 1, 1, '#2d2b31'); }
  }
  if (variant === 4) { for (let i = 1; i < TILE; i += 3) rect(x, i, 5, 2, 2, '#2d2b31'); }
  return c;
}
function floorTile(variant) {
  const [c, x] = mk(TILE, TILE);
  noisyFill(x, 0, 0, TILE, TILE, '#1b1a1e', 4);
  rect(x, TILE - 1, 0, 1, TILE, '#242226'); rect(x, 0, TILE - 1, TILE, 1, '#242226');
  if (variant === 1) { rect(x, 3, 3, 6, 6, '#201f23'); rect(x, 3, 3, 6, 1, '#2a282d'); }
  if (variant === 2) { for (let i = 0; i < 4; i++) rect(x, 2 + i * 2, 4 + (i % 2) * 3, 1, 1, '#2f2d33'); }
  return c;
}
function voidTile() { const [c, x] = mk(TILE, TILE); noisyFill(x, 0, 0, TILE, TILE, '#100F12', 3); return c; }

let atlas = null;
export function getAtlas() {
  if (atlas) return atlas;
  atlas = { wall: [0, 1, 2, 3, 4].map(wallTile), floor: [0, 1, 2].map(floorTile), voidT: [voidTile(), voidTile()] };
  return atlas;
}

// tile classification helpers (shared with game)
export function isFloorCh(ch) { return ch === '.'; }

// Pre-render a level's static layer.
export function renderLevel(level) {
  const A = getAtlas(), { w, h, a } = level;
  const [cv, x] = mk(w * TILE, h * TILE);
  const at = (i, j) => (i < 0 || j < 0 || i >= w || j >= h) ? ' ' : a[j][i];
  const isHidFloorLook = (i, j) => { for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (at(i + di, j + dj) === '.') return true; return false; };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const ch = a[j][i], px = i * TILE, py = j * TILE, r = hash2(i, j);
    if (ch === '.') x.drawImage(A.floor[r < 0.7 ? 0 : r < 0.88 ? 1 : 2], px, py);
    else if (ch === '#' || (ch === 'h' && isHidFloorLook(i, j))) {
      const v = r < 0.45 ? 0 : r < 0.7 ? 1 : r < 0.84 ? 2 : r < 0.92 ? 4 : (hash2(i * 7, j * 3) < 0.5 ? 3 : 0);
      x.drawImage(A.wall[v], px, py);
      if (at(i, j + 1) === '.') { // front face under the wall (fake depth)
        rect(x, px, py + 7, TILE, 5, '#3b393f');
        for (let k = 0; k < TILE; k += 2) { rect(x, px + k + (j & 1), py + 7, 1, 1, '#4a474e'); rect(x, px + k, py + 11, 1, 1, '#2a282d'); }
        rect(x, px, py + 11, TILE, 1, '#232125');
      }
    } else x.drawImage(A.voidT[r < 0.5 ? 0 : 1], px, py);
  }
  // sparse debris on the void for texture
  const rr = rng(level.seed || 7);
  for (let k = 0; k < w * h * 0.5; k++) { const px = (rr() * w * TILE) | 0, py = (rr() * h * TILE) | 0; const i = (px / TILE) | 0, j = (py / TILE) | 0; if (a[j][i] === ' ' || a[j][i] === 'H') rect(x, px, py, 1, 1, '#1d1c20'); }
  return cv;
}

// ---------- post pass: fisheye + posterise/dither + grain ----------
export class Post {
  constructor(w, h) {
    this.w = w; this.h = h; const n = w * h;
    this.nx = new Float32Array(n); this.ny = new Float32Array(n); this.r2 = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x; this.nx[i] = (x + 0.5) / w * 2 - 1; this.ny[i] = (y + 0.5) / h * 2 - 1; this.r2[i] = this.nx[i] ** 2 + this.ny[i] ** 2;
    }
    this.noise = new Int8Array(n * 2); for (let i = 0; i < this.noise.length; i++) this.noise[i] = (Math.random() * 255 - 127) | 0;
    this.bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    this.out = new ImageData(w, h); this.out32 = new Uint32Array(this.out.data.buffer);
  }
  // src: ImageData. p: {k, grain, dither, levels, vig, aberr}
  run(src, p) {
    const { w, h, nx, ny, r2, noise, bayer, out32 } = this, s = src.data, o = out32;
    const k = p.k, inv = 1 / (1 + k), grain = p.grain, dith = p.dither, lv = Math.max(2, p.levels), step = 255 / (lv - 1), vig = p.vig, ab = p.aberr;
    const off = (Math.random() * w * h) | 0, nlen = noise.length;
    const voidPix = (255 << 24) | (0x12 << 16) | (0x0f << 8) | 0x10;
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i++) {
        const f = (1 + k * r2[i]) * inv, u = nx[i] * f, v = ny[i] * f;
        if (u < -1 || u > 1 || v < -1 || v > 1) { o[i] = voidPix; continue; }
        const sx = ((u * 0.5 + 0.5) * (w - 1) + 0.5) | 0, sy = ((v * 0.5 + 0.5) * (h - 1) + 0.5) | 0, si = (sy * w + sx) << 2;
        let r = s[si], g = s[si + 1], b = s[si + 2];
        if (ab > 0) { const ux = u * (1 + ab * r2[i]), sx2 = ((Math.max(-1, Math.min(1, ux)) * 0.5 + 0.5) * (w - 1) + 0.5) | 0; r = s[((sy * w + sx2) << 2)]; }
        const m = 1 - vig * r2[i] * 0.5; r *= m; g *= m; b *= m;
        const d = (bayer[(x & 3) | ((y & 3) << 2)] - 7.5) * dith + noise[(i + off) % nlen] * grain;
        r = ((r + d) / step + 0.5 | 0) * step; g = ((g + d) / step + 0.5 | 0) * step; b = ((b + d * 1.03) / step + 0.5 | 0) * step;
        r = r < 0 ? 0 : r > 255 ? 255 : r | 0; g = g < 0 ? 0 : g > 255 ? 255 : g | 0; b = b < 0 ? 0 : b > 255 ? 255 : b | 0;
        o[i] = (255 << 24) | (b << 16) | (g << 8) | r;
      }
    }
    return this.out;
  }
}
