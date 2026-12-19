// THE SIGNAL — main game: state, simulation (60 Hz), stepped rendering (15 Hz), flow.
import { TILE, VW, VH, C, renderLevel, getAtlas, Post, makeCanvas, disc, rect, ring } from './src/render.js';
import { AudioEngine } from './src/audio.js';
import { LEVELS } from './src/levels.js';
import { TerminalUI, sleep } from './src/ui.js';
import { drawScene } from './src/draw.js';
import { runEnding } from './src/ending.js';

const STEP = 1 / 60, WSTEP = 1 / 15, HZ = 30, DELAY = 17, SIG_CD = 2.6;
const SAVE_KEY = 'the-signal.save.v1', SET_KEY = 'the-signal.settings.v1';
const $ = (id) => document.getElementById(id);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
};

// ---------- canvases ----------
const view = $('view'), vctx = view.getContext('2d'); vctx.imageSmoothingEnabled = false;
const worldCanvas = document.createElement('canvas'); worldCanvas.width = VW; worldCanvas.height = VH;
const wctx = worldCanvas.getContext('2d', { willReadFrequently: true }); wctx.imageSmoothingEnabled = false;
const [lightCanvas, lctx] = makeCanvas(VW, VH);
const post = new Post(VW, VH);
const [vigCanvas, vigCtx] = makeCanvas(VW, VH);
(() => { // cheap static vignette used when effects are reduced
  for (let y = 0; y < VH; y += 2) for (let x = 0; x < VW; x += 2) {
    const nx = (x / VW) * 2 - 1, ny = (y / VH) * 2 - 1, r2 = nx * nx + ny * ny;
    const a = Math.min(0.85, Math.max(0, (r2 - 0.45) * 0.55)); if (a > 0.03) { vigCtx.fillStyle = `rgba(8,7,9,${(Math.round(a * 4) / 4).toFixed(2)})`; vigCtx.fillRect(x, y, 2, 2); }
  }
})();

const audio = new AudioEngine();
const term = new TerminalUI(audio);

// ---------- persistent data ----------
let save = store.get(SAVE_KEY, null) || { chapter: 0, finished: false, rec: { ch: [] }, seen: false };
const settings = Object.assign({ audio: true, reduced: false }, store.get(SET_KEY, {}));
audio.on = settings.audio;
const persist = () => store.set(SAVE_KEY, save);
const persistSettings = () => store.set(SET_KEY, settings);

// ---------- input ----------
const K = new Set(), pressed = new Set();
const GAME_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'KeyE', 'Escape']);

// ---------- state ----------
const HX = new Float32Array(HZ * 3600), HY = new Float32Array(HZ * 3600);
const S = {
  mode: 'title', chapter: 0, level: null, objs: [], objById: {}, gates: [], flags: {},
  p: { x: 0, y: 0, vx: 0, vy: 0 }, cam: { x: 0, y: 0 },
  T: 0, vt: 0, frame: 0, lastIdx: 0, sigCd: 0, sigFlash: 0, stuck: 0, moving: false, showPlayer: true,
  pulses: [], echoQ: [], pid: 0, near: null, light: 30, dim: 0.2, seenC: 0,
  ghost: { x: 0, y: 0, on: false, vis: 0, moving: false },
  motes: [], trail: [], trailI: 0, stepAcc: 0, trailT: 0,
  kCur: 0.2, kick: 0, shake: 0, shakeT: 0, shx: 0, shy: 0,
  fx: { mul: 1 }, reduced: settings.reduced, stats: { signals: 0, signalsHere: 0, echoSeen: false },
  lightCanvas, atlasWall: getAtlas().wall[0], rec: { ch: save.rec && save.rec.ch ? save.rec.ch : [] }, recCur: null, replay: null,
  hintShown: -1, hist: { HX, HY }, nextRec: 0,
};
for (let i = 0; i < 40; i++) S.motes.push({ x: Math.random() * VW, y: Math.random() * VH, par: 0.2 + Math.random() * 0.6, a: 0.12 + Math.random() * 0.35, vx: (Math.random() - 0.5) * 2, vy: (Math.random() - 0.5) * 1.5 });
for (let i = 0; i < 22; i++) S.trail.push({ x: 0, y: 0, life: 0 });

// ---------- DOM helpers ----------
const el = { hud: $('hud'), chap: $('chap'), frag: $('frag'), coords: $('coords'), sys: $('sys'), prompt: $('prompt'), hint: $('hint'), sigbar: $('sigbar'), sigfill: $('sigbar').firstElementChild, fade: $('fade'), card: $('card'), corner: $('corner'), touch: $('touch') };
const show = (n) => $(n).classList.remove('hidden'), hide = (n) => $(n).classList.add('hidden');
function setFade(a, ms = 1000) { el.fade.style.transitionDuration = ms + 'ms'; el.fade.style.opacity = a; }
let sysTimer = 0;
function say(t, dur = 3400) { el.sys.textContent = t; el.sys.style.opacity = 1; clearTimeout(sysTimer); sysTimer = setTimeout(() => { el.sys.style.opacity = 0; }, dur); }
function chapterCard(def) { const b = el.card.querySelector('b'), s = el.card.querySelector('span'); b.textContent = def.roman; s.textContent = def.title; el.card.classList.remove('show'); void el.card.offsetWidth; el.card.classList.add('show'); }

// ---------- the API handed to level scripts ----------
const G = {
  get flags() { return S.flags; }, set flags(v) { S.flags = v; },
  get T() { return S.T; }, get player() { return S.p; }, get ghost() { return S.ghost; }, get stats() { return S.stats; }, get objs() { return S.objs; },
  audio, say, cur: null,
  obj: (id) => S.objById[id],
  kick: (v) => { S.kick = Math.min(0.6, S.kick + v); },
  shake: (amp, dur) => { if (S.reduced) return; S.shake = amp; S.shakeT = dur; },
  progress: () => { S.stuck = 0; hideHint(); },
  setFrag: (n, m) => { el.frag.textContent = `FRAGMENTS ${n}/${m}`; },
  setOpen(ob, open, hold = false) {
    if (ob.open === open) return;
    ob.open = open; if (open) { ob.everOpened = true; if (!hold) ob.latch = true; }
    if (hold) audio.tone(open ? 300 : 200, 0.2, 0.04, 'square'); else audio.door();
    if (!hold) G.shake(1.5, 0.7);
  },
  openText(lines, cb, opts) { const src = G.cur; S.mode = 'terminal'; term.openText(lines, () => { if (src) src.read = true; cb && cb(); }, opts); },
  openOrder(cfg) { S.mode = 'terminal'; term.openOrder(cfg); },
  openKeypad(cfg) { S.mode = 'terminal'; term.openKeypad(cfg); },
  cutscene(name) { runCutscene(name); },
};
term.onExit = () => { if (S.mode === 'terminal') { S.mode = 'play'; pressed.clear(); } };

// ---------- level loading ----------
function loadLevel(i, { card = true } = {}) {
  const def = LEVELS[i], b = def.build(), grid = b.grid, { w, h } = grid;
  const L = { def, id: def.id, w, h, a: grid.a, seed: def.seed, conduits: b.conduits || [] };
  L.canvas = renderLevel(L);
  [L.memory, L.mctx] = makeCanvas(w * TILE, h * TILE);
  L.hidden = []; L.glow = new Float32Array(w * h); L.min = new Float32Array(w * h); L.open = new Uint8Array(w * h); L.hit = new Int32Array(w * h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const ch = L.a[y][x]; if (ch === 'h' || ch === 'H') L.hidden.push({ x, y, i: y * w + x, ch }); }
  S.level = L; S.chapter = i;
  S.objs = b.objects.map((o) => Object.assign({ glow: 0, known: false, on: false, seen: false, anim: 0, lastPulse: -1, flick: 0, taken: false, read: false }, o));
  S.objById = {}; S.objs.forEach((o) => { S.objById[o.id] = o; }); S.gates = S.objs.filter((o) => o.type === 'gate');
  S.p.x = b.start.x * TILE; S.p.y = b.start.y * TILE; S.p.vx = S.p.vy = 0; S.cam.x = S.p.x; S.cam.y = S.p.y;
  S.T = 0; S.vt = 0; S.lastIdx = 0; HX[0] = S.p.x; HY[0] = S.p.y; S.sigCd = 0; S.stuck = 0; S.pulses.length = 0; S.echoQ.length = 0; S.near = null;
  S.ghost.on = def.ghost; S.ghost.vis = 0; S.ghost.x = S.p.x; S.ghost.y = S.p.y; S.ghost.moving = false;
  S.light = def.light; S.kCur = def.base; S.kick = 0; S.shake = 0; S.stats.signalsHere = 0; S.showPlayer = true; S.hintShown = -1; S.nextRec = 0;
  S.recCur = S.rec.ch[i] = { pts: [], sig: [], dur: 0, w: w * TILE, h: h * TILE };
  el.frag.textContent = ''; el.coords.textContent = ''; el.chap.textContent = `${def.roman} · ${def.title}`; hideHint();
  def.init(G);
  audio.setMood(1); audio.setDrone([140, 150, 165, 120, 190][i] || 140);
  if (card) chapterCard(def);
  paintMemory(true);
}
function paintMemory(force) {
  const L = S.level; if (!L) return;
  const dx = S.p.x - (L.lastMx || -999), dy = S.p.y - (L.lastMy || -999);
  if (!force && dx * dx + dy * dy < 36) return;
  L.lastMx = S.p.x; L.lastMy = S.p.y; disc(L.mctx, S.p.x, S.p.y, Math.round(S.light * 0.95), '#fff');
}

// ---------- solidity ----------
function solidTile(tx, ty) {
  const L = S.level; if (tx < 0 || ty < 0 || tx >= L.w || ty >= L.h) return true;
  const ch = L.a[ty][tx]; if (ch === '.') return false; if (ch === 'h') return !L.open[ty * L.w + tx]; return true;
}
function solidPt(x, y) {
  if (solidTile(Math.floor(x / TILE), Math.floor(y / TILE))) return true;
  for (const g of S.gates) { if ((!g.open || g.anim < 0.5) && x >= g.x * TILE - g.w / 2 && x < g.x * TILE + g.w / 2 && y >= g.y * TILE - g.h / 2 && y < g.y * TILE + g.h / 2) return true; }
  return false;
}
const blocked = (x, y) => { const r = 2.5; return solidPt(x - r, y - r) || solidPt(x + r, y - r) || solidPt(x - r, y + r) || solidPt(x + r, y + r); };
const rectDist = (ob) => { const dx = Math.max(0, Math.abs(S.p.x - ob.x * TILE) - ob.w / 2), dy = Math.max(0, Math.abs(S.p.y - ob.y * TILE) - ob.h / 2); return Math.hypot(dx, dy); };

// ---------- hints ----------
function hideHint() { el.hint.style.opacity = 0; S.hintShown = -1; }
function updateHints() {
  const h = S.level.def.hints && S.level.def.hints(G); if (!h) { if (S.hintShown >= 0) hideHint(); return; }
  const early = h[0] === '[ SPACE ]', t1 = early ? 9 : 75, t2 = early ? 40 : 160;
  const lvl = S.stuck > t2 ? 1 : S.stuck > t1 ? 0 : -1;
  if (lvl !== S.hintShown) { S.hintShown = lvl; if (lvl < 0 || !h[lvl]) el.hint.style.opacity = 0; else { el.hint.textContent = h[lvl]; el.hint.style.opacity = 1; } }
}

// ---------- signal ----------
function emit() {
  if (S.sigCd > 0) return;
  S.sigCd = SIG_CD; S.stats.signals++; S.stats.signalsHere++;
  S.pulses.push({ id: ++S.pid, x: S.p.x, y: S.p.y, r: 0, max: 104, speed: 125, kind: 'direct', age: 0 });
  S.echoQ.push({ at: S.T + DELAY, x: S.p.x, y: S.p.y });
  S.recCur.sig.push([+S.T.toFixed(2), Math.round(S.p.x), Math.round(S.p.y)]);
  audio.pulse(); G.kick(0.16); S.sigFlash = 0.2; G.shake(1.2, 0.25);
}
function spawnEcho(e) {
  S.pulses.push({ id: ++S.pid, x: e.x, y: e.y, r: 0, max: 104, speed: 125, kind: 'echo', age: 0 });
  const d = Math.hypot(e.x - S.p.x, e.y - S.p.y);
  audio.echo(Math.max(0.35, 1 - d / 420), Math.max(-1, Math.min(1, (e.x - S.p.x) / 220)));
  G.kick(0.1);
  if (!S.stats.echoSeen) { S.stats.echoSeen = true; say('RESPONSE RECEIVED.'); }
}
function updatePulses(dt) {
  const L = S.level, def = L.def;
  for (let n = S.pulses.length - 1; n >= 0; n--) {
    const pl = S.pulses[n]; pl.age += dt; pl.r += pl.speed * dt * (1 - pl.r / pl.max * 0.55);
    const r = pl.r;
    for (let k = 0; k < L.hidden.length; k++) {
      const t = L.hidden[k]; if (L.hit[t.i] === pl.id) continue;
      const dx = t.x * TILE + 6 - pl.x, dy = t.y * TILE + 6 - pl.y; if (dx * dx + dy * dy <= r * r) {
        L.hit[t.i] = pl.id; L.glow[t.i] = 1; L.min[t.i] = t.ch === 'h' ? 0.35 : 0.18; if (t.ch === 'h') L.open[t.i] = 1;
      }
    }
    for (const ob of S.objs) {
      if (ob.lastPulse === pl.id || ob.type === 'gate') continue;
      const dx = ob.x * TILE - pl.x, dy = ob.y * TILE - pl.y; if (dx * dx + dy * dy <= r * r) {
        ob.lastPulse = pl.id; if (ob.hidden) { ob.glow = 1; ob.known = true; }
        if (ob.pulses && def.pulse) def.pulse(G, ob, pl.kind);
      }
    }
    if (pl.r >= pl.max) S.pulses.splice(n, 1);
  }
  // fade glows
  for (let k = 0; k < L.hidden.length; k++) { const i = L.hidden[k].i; if (L.glow[i] > L.min[i]) L.glow[i] = Math.max(L.min[i], L.glow[i] - dt * 0.28); }
  for (const ob of S.objs) { if (ob.hidden && ob.glow > 0) ob.glow = Math.max(0, ob.glow - dt * 0.2); if (ob.flick > 0) ob.flick -= dt * 2; }
}

// ---------- the echo: the operator's own movement, replayed 17 seconds late ----------
function updateGhost(dt) {
  const gh = S.ghost; if (!gh.on) return;
  const t = S.T - DELAY; let x, y;
  if (t <= 0) { x = HX[0]; y = HY[0]; } else {
    const f = t * HZ, i0 = Math.floor(f), u = f - i0, i1 = Math.min(i0 + 1, S.lastIdx);
    x = HX[i0] + (HX[i1] - HX[i0]) * u; y = HY[i0] + (HY[i1] - HY[i0]) * u;
  }
  gh.moving = Math.hypot(x - gh.x, y - gh.y) > 0.25 * (dt / STEP);
  gh.x = x; gh.y = y; if (S.T > 1.5) gh.vis = Math.min(1, gh.vis + dt * 0.5);
}

// ---------- simulation step (60 Hz) ----------
function updatePlay(dt) {
  const L = S.level, def = L.def, p = S.p;
  S.T += dt; S.vt += dt; S.stuck += dt; S.sigCd = Math.max(0, S.sigCd - dt); S.sigFlash = Math.max(0, S.sigFlash - dt);
  let ix = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0);
  let iy = (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0);
  if (ix && iy) { ix *= 0.7071; iy *= 0.7071; }
  p.vx += ix * 520 * dt; p.vy += iy * 520 * dt;
  if (!ix) p.vx *= Math.exp(-dt * 13); if (!iy) p.vy *= Math.exp(-dt * 13);
  const sp = Math.hypot(p.vx, p.vy), MAX = 56; if (sp > MAX) { p.vx *= MAX / sp; p.vy *= MAX / sp; }
  const nx = p.x + p.vx * dt; if (!blocked(nx, p.y)) p.x = nx; else p.vx = 0;
  const ny = p.y + p.vy * dt; if (!blocked(p.x, ny)) p.y = ny; else p.vy = 0;
  const speed = Math.hypot(p.vx, p.vy); S.moving = speed > 8;
  if (S.moving) { S.stepAcc += speed * dt; if (S.stepAcc > 9) { S.stepAcc = 0; audio.step(); } S.trailT -= dt; if (S.trailT <= 0) { S.trailT = 0.05; const t = S.trail[S.trailI++ % S.trail.length]; t.x = p.x + (Math.random() - 0.5) * 3; t.y = p.y + (Math.random() - 0.5) * 3 + 1; t.life = 0.5; } }
  for (const t of S.trail) if (t.life > 0) t.life -= dt;

  if (pressed.has('Space')) emit();
  // history for the echo (30 Hz samples) + the permanent record used by Chapter IV
  const idx = Math.floor(S.T * HZ);
  while (S.lastIdx < idx && S.lastIdx < HX.length - 2) { S.lastIdx++; HX[S.lastIdx] = p.x; HY[S.lastIdx] = p.y; }
  if (S.T >= S.nextRec) { S.nextRec += 0.5; S.recCur.pts.push([Math.round(p.x), Math.round(p.y)]); S.recCur.dur = S.T; }

  while (S.echoQ.length && S.echoQ[0].at <= S.T) spawnEcho(S.echoQ.shift());
  updatePulses(dt); updateGhost(dt);
  for (const g of S.gates) g.anim += ((g.open ? 1 : 0) - g.anim) * Math.min(1, dt * 3);
  if (def.update) def.update(G, dt);

  // nearest interactable
  let best = null, bd = 15;
  for (const ob of S.objs) {
    if (!ob.use) continue; if (ob.hidden && !(ob.glow > 0.05 || ob.known)) continue; if (def.canUse && !def.canUse(G, ob)) continue;
    const d = rectDist(ob); if (d < bd) { bd = d; best = ob; }
  }
  S.near = best;
  if (best && pressed.has('KeyE')) { G.cur = best; def.interact(G, best); G.cur = null; }
  // exits
  for (const ob of S.objs) if (ob.type === 'exit' && ob.open && Math.abs(p.x - ob.x * TILE) < ob.w / 2 - 3 && Math.abs(p.y - ob.y * TILE) < ob.h / 2 - 3 && S.mode === 'play') { finishChapter(); break; }

  // camera, light, memory
  const tx = p.x + p.vx * 0.35, ty = p.y + p.vy * 0.35, k = 1 - Math.exp(-dt * 4.5);
  S.cam.x += (tx - S.cam.x) * k; S.cam.y += (ty - S.cam.y) * k;
  S.light += (def.light - S.light) * Math.min(1, dt * 2);
  paintMemory();
  updateFisheye(dt, speed);
  audio.tick(dt);
  updateHints();
  if (def.id === 'source') { const m = S.objById.machine; const d = Math.max(0, Math.round((Math.hypot(p.x - m.x * TILE, p.y - m.y * TILE) - 42) / TILE)); const txt = `DISTANCE: ${d}`; if (el.coords.textContent !== txt) el.coords.textContent = txt; }
}

function updateFisheye(dt, speed) {
  const def = S.level.def; let k = def.base + (speed / 56) * 0.045 + S.kick + (S.storyK || 0);
  for (const pl of S.pulses) k += 0.09 * Math.sin(Math.min(1, pl.r / pl.max) * Math.PI) * (pl.kind === 'echo' ? 1.2 : 1);
  let near = 99; for (const ob of S.objs) if (ob.type === 'machine' || ob.type === 'receiver' || ob.type === 'exit' || ob.type === 'terminal' || ob.type === 'symbol' || ob.type === 'pedestal') { const d = Math.hypot(S.p.x - ob.x * TILE, S.p.y - ob.y * TILE); if (d < near) near = d; }
  if (near < 70) k += 0.055 * (1 - near / 70);
  S.kick *= Math.exp(-dt * 3.2);
  S.kCur += (k - S.kCur) * Math.min(1, dt * 7);
  if (S.shakeT > 0) S.shakeT -= dt; else S.shake = 0;
}

function finishChapter() {
  if (S.mode !== 'play') return;
  S.mode = 'transition'; const i = S.chapter;
  audio.chord([196, 247, 294], 2.2, 0.06); G.kick(0.3);
  save.chapter = Math.max(save.chapter, i + 1); save.rec = { ch: S.rec.ch.map((c) => c || null) }; persist();
  setFade(1, 1600);
  setTimeout(() => { loadLevel(i + 1); S.mode = 'play'; pressed.clear(); setFade(0, 2200); }, 1900);
}

// ---------- stepped world rendering (15 Hz) ----------
function renderWorld() {
  if (S.shake > 0 && S.shakeT > 0 && !S.reduced) { S.shx = Math.round((Math.random() - 0.5) * 2 * S.shake); S.shy = Math.round((Math.random() - 0.5) * 2 * S.shake); } else { S.shx = S.shy = 0; }
  S.frame++;
  if (S.mode === 'replay') drawReplay(wctx); else if (S.level) drawScene(S, wctx, lctx);
  const m = S.fx.mul;
  if (S.reduced || m <= 0.002) {
    vctx.drawImage(worldCanvas, 0, 0); if (S.reduced && m > 0.5) vctx.drawImage(vigCanvas, 0, 0);
  } else {
    const src = wctx.getImageData(0, 0, VW, VH);
    const out = post.run(src, { k: Math.min(0.62, S.kCur * m), grain: 0.03 * m, dither: 1.2 * m, levels: Math.round(18 + (1 - m) * 140), vig: 0.7 * m, aberr: 0.003 * m });
    vctx.putImageData(out, 0, 0);
  }
  updateHud();
}
let lastPrompt = '', lastBar = -1;
function updateHud() {
  const pr = (S.mode === 'play' && S.near) ? `[ E ]  ${S.near.prompt || ''}` : '';
  if (pr !== lastPrompt) { lastPrompt = pr; el.prompt.textContent = pr; el.prompt.style.opacity = pr ? 1 : 0; }
  const cool = S.sigCd > 0, b = cool ? Math.round((1 - S.sigCd / SIG_CD) * 50) : 50;
  if (b !== lastBar) { lastBar = b; el.sigbar.classList.toggle('cool', cool); el.sigfill.style.transform = `scaleX(${b / 50})`; }
}

// ---------- Chapter IV: the transmission and the replay ----------
function posIn(ch, lt) {
  const pts = ch.pts; if (!pts.length) return [ch.w / 2, ch.h / 2];
  const f = Math.max(0, lt) / 0.5, i = Math.min(pts.length - 1, Math.floor(f)), j = Math.min(pts.length - 1, i + 1), u = Math.min(1, f - i);
  return [pts[i][0] + (pts[j][0] - pts[i][0]) * u, pts[i][1] + (pts[j][1] - pts[i][1]) * u];
}
function buildReplay() {
  const chs = [], ev = []; let off = 0;
  for (let i = 0; i < 4; i++) { const c = S.rec.ch[i]; if (!c || !c.pts || !c.pts.length) continue; c.dur = Math.max(c.dur || 0, c.pts.length * 0.5); chs.push({ c, off, i }); c.sig.forEach(([t]) => { ev.push({ at: off + t, k: 'p' }); if (t + DELAY <= c.dur) ev.push({ at: off + t + DELAY, k: 'e' }); }); off += c.dur + 1; }
  ev.sort((a, b) => a.at - b.at);
  if (!chs.length) { const c = { pts: [[100, 100], [140, 100], [140, 140]], sig: [[0.5, 100, 100]], dur: 40, w: 300, h: 300 }; chs.push({ c, off: 0, i: 0 }); ev.push({ at: 0.5, k: 'p' }, { at: 17.5, k: 'e' }); off = 41; }
  return { chs, ev, total: off, scale: Math.max(8, off / 24), t: 0, ei: 0, lastSnd: 0 };
}
function drawReplay(w) {
  const R = S.replay; w.globalAlpha = 1; w.fillStyle = '#050405'; w.fillRect(0, 0, VW, VH);
  if (!R) return;
  w.fillStyle = '#17161a'; for (let y = 12; y < VH; y += 12) for (let x = 12; x < VW; x += 12) w.fillRect(x, y, 1, 1);
  const seg = R.chs.slice().reverse().find((s) => R.t >= s.off) || R.chs[0], c = seg.c, lt = Math.min(R.t - seg.off, c.dur);
  const s = Math.min(176 / c.w, 100 / c.h), ox = 192 - c.w * s / 2, oy = 108 - c.h * s / 2, X = (x) => Math.round(ox + x * s), Y = (y) => Math.round(oy + y * s);
  const n = Math.min(c.pts.length, Math.floor(lt / 0.5) + 1);
  for (let i = 0; i < n; i++) { w.fillStyle = '#6a666e'; w.fillRect(X(c.pts[i][0]), Y(c.pts[i][1]), 1, 1); }
  for (const sg of c.sig) {
    const [t, x, y] = sg;
    for (const [te, col] of [[t, C.hi], [t + DELAY, C.redhi]]) {
      if (te > c.dur || lt < te) continue; const age = (lt - te) / R.scale; if (age > 1.4) continue;
      w.globalAlpha = 1 - age / 1.4; ring(w, X(x), Y(y), age * 34, col, 2); ring(w, X(x), Y(y), age * 34 + 2, col, 3);
    }
  }
  w.globalAlpha = 1;
  const [hx, hy] = posIn(c, lt), [gx, gy] = posIn(c, lt - DELAY);
  if (lt > 0) { const j = S.frame % 5 === 0 ? 1 : 0; rect(w, X(gx) - 2 + j, Y(gy) - 2, 5, 5, '#762F42'); rect(w, X(gx) - 1, Y(gy) - 1, 3, 3, '#cfc5cf'); }
  rect(w, X(hx) - 2, Y(hy) - 2, 5, 5, '#8d8991'); rect(w, X(hx) - 1, Y(hy) - 1, 3, 3, C.hi);
  w.fillStyle = '#2a282d'; w.fillRect(16, 205, 352, 1); w.fillStyle = C.grey; w.fillRect(16, 205, Math.round(352 * Math.min(1, R.t / R.total)), 1);
}
function updateReplay(dt) {
  const R = S.replay; if (!R) return; R.t += dt * R.scale;
  while (R.ei < R.ev.length && R.ev[R.ei].at <= R.t) { const e = R.ev[R.ei++]; const now = performance.now(); if (now - R.lastSnd > 180) { R.lastSnd = now; if (e.k === 'p') audio.pulse(); else audio.echo(0.5); } }
  S.kCur += (0.34 - S.kCur) * Math.min(1, dt * 3);
}

async function runCutscene(name) {
  if (name === 'ending') return startEnding();
  if (name !== 'source') return;
  S.mode = 'cutscene'; pressed.clear(); audio.transmission(2.8); G.kick(0.4); G.shake(3, 1.2); setFade(1, 1400);
  await sleep(1500); hide('hud'); el.prompt.style.opacity = 0;
  term.openText(['INCOMING TRANSMISSION', '', 'ORIGIN: UNKNOWN', 'TIMESTAMP: 00:00:17', '', 'MESSAGE:', '...'], null, { auto: true, cps: 15 });
  audio.setMood(0.55, 3);
  while (!term.done) await sleep(100);
  await sleep(3200); term.close(false); await sleep(900);
  // the machine plays back everything the operator has ever sent — and everything that followed, 17 seconds late
  S.replay = buildReplay(); S.mode = 'replay'; S.storyK = 0.12; audio.setMood(0.8); setFade(0, 1400);
  await new Promise((res) => { const iv = setInterval(() => { if (S.replay.t > S.replay.total + 12 || S.mode !== 'replay') { clearInterval(iv); res(); } }, 100); });
  S.mode = 'cutscene'; setFade(1, 1200); await sleep(1400);
  term.openText(['SOURCE LOCATED.', '', 'DISTANCE: 0', '', 'TRANSMISSION CONTINUES.'], null, { auto: true, cps: 13 });
  while (!term.done) await sleep(100);
  await sleep(3000); term.close(false); await sleep(600);
  S.replay = null; S.storyK = 0; save.chapter = Math.max(save.chapter, 4); save.rec = { ch: S.rec.ch }; persist();
  loadLevel(4); S.mode = 'play'; show('hud'); pressed.clear(); setFade(0, 2600);
}

// ---------- the ending ----------
function startEnding() {
  S.mode = 'ending';
  runEnding({
    audio, fx: S.fx, setFade,
    begin() { hide('hud'); hide('corner'); hide('touch'); el.prompt.style.opacity = 0; S.near = null; S.p.vx = S.p.vy = 0; S.moving = false; S.light = 90; S.level.def.light = 110; },
    tween(ms, fn) { return new Promise((res) => { const t0 = performance.now(); const f = () => { const t = Math.min(1, (performance.now() - t0) / ms); fn(t); if (t < 1) requestAnimationFrame(f); else res(); }; f(); }); },
    finished() { save.finished = true; save.chapter = 4; persist(); },
  });
}

// ---------- main loop ----------
let last = performance.now(), acc = 0, wacc = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (S.mode === 'paused') return;
  acc += dt; let n = 0;
  while (acc >= STEP && n < 6) { tick(STEP); acc -= STEP; n++; }
  if (n === 6) acc = 0;
  pressed.clear();
  wacc += dt;
  if (wacc >= WSTEP) { wacc = wacc > WSTEP * 3 ? 0 : wacc - WSTEP; if (S.level) renderWorld(); }
}
function tick(dt) {
  switch (S.mode) {
    case 'play': updatePlay(dt); break;
    case 'terminal': term.tick(dt); S.vt += dt; if (S.level) { updateFisheye(dt, 0); updatePulses(dt); } break;
    case 'cutscene': term.tick(dt); S.kCur += (0.3 - S.kCur) * dt; break;
    case 'replay': updateReplay(dt); break;
    case 'ending': S.vt += dt; S.kCur += (0 - S.kCur) * dt; { const k = 1 - Math.exp(-dt * 4); S.cam.x += (S.p.x - S.cam.x) * k; S.cam.y += (S.p.y - S.cam.y) * k; S.light += (S.level.def.light - S.light) * Math.min(1, dt); } break;
    case 'title': case 'controls': S.vt += dt; S.kCur += (0.26 - S.kCur) * dt; for (const m of S.motes) { m.x += m.vx * dt; m.y += m.vy * dt; } break;
    default: break;
  }
  if (S.mode !== 'paused') for (const m of S.motes) { m.x += m.vx * dt * 3; m.y += m.vy * dt * 3; }
}
requestAnimationFrame(frame);

// ---------- menus & flow ----------
function applySettingsUI() {
  const a = settings.audio ? 'ON' : 'OFF';
  $('t-audio').textContent = `AUDIO: ${a}`; $('p-audio').textContent = `AUDIO: ${a}`;
  $('t-fx').textContent = `FX: ${settings.reduced ? 'REDUCED' : 'FULL'}`; $('p-fx').textContent = `REDUCED EFFECTS: ${settings.reduced ? 'ON' : 'OFF'}`;
  $('c-audio').classList.toggle('off', !settings.audio); $('c-fx').classList.toggle('off', settings.reduced);
  S.reduced = settings.reduced;
}
function toggleAudio() { settings.audio = !settings.audio; audio.setEnabled(settings.audio); audio.on = settings.audio; persistSettings(); applySettingsUI(); }
function toggleFx() { settings.reduced = !settings.reduced; persistSettings(); applySettingsUI(); }
$('t-audio').onclick = $('p-audio').onclick = $('c-audio').onclick = toggleAudio;
$('t-fx').onclick = $('p-fx').onclick = $('c-fx').onclick = toggleFx;

function refreshTitle() {
  const has = save.chapter > 0 || save.finished;
  $('t-begin').textContent = has ? '[ CONTINUE ]' : '[ BEGIN ]';
  $('t-erase').classList.toggle('hidden', !has);
}

$('t-begin').onclick = () => {
  audio.init(); audio.resume(); audio.setEnabled(settings.audio);
  hide('title');
  if (!save.seen && save.chapter === 0) { S.mode = 'controls'; show('controls'); }
  else startGame();
};
function startGame() {
  hide('controls'); show('hud'); show('corner');
  if (matchMedia('(pointer: coarse)').matches) show('touch');
  const ch = save.finished ? 4 : Math.min(save.chapter, LEVELS.length - 1);
  setFade(1, 0);
  loadLevel(ch, { card: !save.finished }); S.mode = 'play'; pressed.clear(); save.seen = true; persist();
  requestAnimationFrame(() => setFade(0, 2600));
  if (save.finished) { setTimeout(() => { if (S.mode === 'play') startEnding(); }, 1800); }
}

$('controls').addEventListener('pointerdown', () => { if (S.mode === 'controls') startGame(); });

function openPause() { if (S.mode !== 'play') return; S.mode = 'paused'; K.clear(); show('pause'); audio.setMood(0.25, 0.6); }
function closePause() { hide('pause'); hide('confirm'); S.mode = 'play'; pressed.clear(); last = performance.now(); audio.setMood(1, 0.6); }
$('p-resume').onclick = closePause; $('c-pause').onclick = () => (S.mode === 'paused' ? closePause() : openPause());
const askErase = () => { show('confirm'); hide('pause'); hide('title'); };
$('p-restart').onclick = askErase; $('t-erase').onclick = askErase;
$('x-no').onclick = () => { hide('confirm'); if (S.mode === 'paused') show('pause'); else show('title'); };
$('x-yes').onclick = () => { store.del(SAVE_KEY); location.reload(); };

addEventListener('keydown', (e) => {
  audio.resume();
  if (S.mode === 'controls') { e.preventDefault(); startGame(); return; }
  if (S.mode === 'ending' || S.mode === 'cutscene' || S.mode === 'replay' || S.mode === 'transition') { if (GAME_KEYS.has(e.code)) e.preventDefault(); return; }
  if (term.open) { if (term.key(e.code)) e.preventDefault(); return; }
  if (S.mode === 'title') return;
  if (e.code === 'Escape') { e.preventDefault(); if (e.repeat) return; if (S.mode === 'paused') { if (!$('confirm').classList.contains('hidden')) { hide('confirm'); show('pause'); } else closePause(); } else openPause(); return; }
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (e.repeat) return;
  K.add(e.code); pressed.add(e.code);
});
addEventListener('keyup', (e) => { K.delete(e.code); });
addEventListener('blur', () => { K.clear(); if (S.mode === 'play') openPause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) { K.clear(); if (S.mode === 'play') openPause(); } });
addEventListener('contextmenu', (e) => e.preventDefault());

// touch controls
document.querySelectorAll('#touch button').forEach((b) => {
  const code = b.dataset.k;
  const down = (e) => { e.preventDefault(); audio.init(); audio.resume(); if (term.open) { term.key(code); return; } b.classList.add('down'); K.add(code); pressed.add(code); };
  const up = (e) => { e.preventDefault(); b.classList.remove('down'); K.delete(code); };
  b.addEventListener('pointerdown', down); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up);
});

// ---------- boot ----------
applySettingsUI(); refreshTitle();
loadLevel(0, { card: false }); S.mode = 'title';
if (new URLSearchParams(location.search).has('debug')) window.__SIGNAL__ = { S, G, LEVELS, save, loadLevel, term, K, pressed, startGame, finishChapter, emit };
