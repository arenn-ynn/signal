// Scene drawing: everything that goes into the low-resolution world buffer each (stepped) frame.
import { TILE, VW, VH, C, rect, disc, ring, glyph, digits, hash2 } from './render.js';

const Q = (a) => a <= 0.04 ? 0 : a < 0.3 ? 0.25 : a < 0.55 ? 0.5 : a < 0.8 ? 0.75 : 1; // stepped alpha

// brightness of a world point from the operator's own light
export function lightAt(S, x, y) {
  const d = Math.hypot(x - S.p.x, y - S.p.y), R = S.light;
  return d < R * 0.6 ? 1 : d < R * 0.85 ? 0.6 : d < R ? 0.3 : 0;
}

function disk(ctx, x, y, r, col) { disc(ctx, x, y, r, col); }

export function drawScene(S, wctx, lctx) {
  const L = S.level, cx = Math.round(S.cam.x - VW / 2) + S.shx, cy = Math.round(S.cam.y - VH / 2) + S.shy;
  S.vx = cx; S.vy = cy;
  wctx.globalAlpha = 1; wctx.fillStyle = C.deep; wctx.fillRect(0, 0, VW, VH);
  wctx.drawImage(L.canvas, -cx, -cy);

  // ---- darkness mask (black everywhere, holes where light falls) ----
  lctx.globalCompositeOperation = 'source-over'; lctx.fillStyle = '#000'; lctx.globalAlpha = 1; lctx.fillRect(0, 0, VW, VH);
  lctx.globalCompositeOperation = 'destination-out';
  lctx.globalAlpha = S.dim; // memory of explored space
  lctx.drawImage(L.memory, -cx, -cy);
  lctx.globalAlpha = 1;
  const hole = (x, y, r, a) => { lctx.globalAlpha = a; disc(lctx, x - cx, y - cy, r, '#000'); };
  const R = S.light;
  hole(S.p.x, S.p.y, R, 0.3); hole(S.p.x, S.p.y, R * 0.85, 0.5); hole(S.p.x, S.p.y, R * 0.6, 1);
  if (S.ghost.on && S.ghost.vis > 0.1) { hole(S.ghost.x, S.ghost.y, 18, 0.3); hole(S.ghost.x, S.ghost.y, 10, 0.5); }
  for (const pl of S.pulses) {
    const a = 0.32 * (1 - pl.r / pl.max);
    hole(pl.x, pl.y, pl.r, a > 0.04 ? Math.min(0.5, a + 0.12) : 0.12);
  }
  for (const ob of S.objs) {
    if (ob.type === 'receiver' && ob.on) hole(ob.x * TILE, ob.y * TILE, 26, 0.35);
    if ((ob.type === 'symbol' && ob.on) || (ob.type === 'pedestal' && ob.on)) hole(ob.x * TILE, ob.y * TILE, 16, 0.4);
    if (ob.type === 'plate' && ob.on) hole(ob.x * TILE, ob.y * TILE, 20, 0.4);
    if (ob.type === 'exit' && ob.open) hole(ob.x * TILE, ob.y * TILE, 26, 0.5);
    if (ob.type === 'machine' && S.flags.ready) hole(ob.x * TILE, ob.y * TILE, 62, 0.35);
  }
  lctx.globalAlpha = 1;
  wctx.drawImage(S.lightCanvas, 0, 0);

  // ---- hidden geometry that has been called by the signal ----
  const tmp = L.hidden;
  for (let n = 0; n < tmp.length; n++) {
    const t = tmp[n], g = L.glow[t.i]; if (g <= 0.03) continue;
    const px = t.x * TILE - cx, py = t.y * TILE - cy; if (px < -TILE || py < -TILE || px > VW || py > VH) continue;
    wctx.globalAlpha = Q(g);
    if (t.ch === 'h') {
      rect(wctx, px, py, TILE, TILE, '#26242a'); rect(wctx, px, py, TILE, 1, '#77747A'); rect(wctx, px, py + TILE - 1, TILE, 1, '#46434a');
      for (let k = 2; k < TILE; k += 4) rect(wctx, px + k, py + 5, 2, 2, '#3b393f');
    } else wctx.drawImage(S.atlasWall, px, py);
  }
  wctx.globalAlpha = 1;

  // ---- conduits ----
  for (const cd of L.conduits) {
    const on = S.objById[cd.plate] && S.objById[cd.plate].on, latched = S.objById[cd.gate] && S.objById[cd.gate].open && S.objById[cd.gate].latch;
    const lit = on || latched;
    wctx.fillStyle = lit ? C.hi : '#35333a';
    for (let s = 0; s < cd.path.length - 1; s++) {
      const [x0, y0] = cd.path[s], [x1, y1] = cd.path[s + 1];
      const len = Math.hypot(x1 - x0, y1 - y0) * TILE, n = Math.floor(len / 4);
      for (let k = 0; k <= n; k++) {
        const u = k / n, px = (x0 + (x1 - x0) * u) * TILE - cx, py = (y0 + (y1 - y0) * u) * TILE - cy;
        if (px < 0 || py < 0 || px >= VW || py >= VH) continue;
        const a = lit ? 1 : Math.min(0.9, lightAt(S, px + cx, py + cy) + 0.25 * S.seenC);
        if (a <= 0) continue; wctx.globalAlpha = Q(a) * (lit ? (((k + S.frame) % 6 < 3) ? 1 : 0.5) : 1); wctx.fillRect(px | 0, py | 0, 1, 1);
      }
    }
  }
  wctx.globalAlpha = 1;

  // ---- objects ----
  for (const ob of S.objs) drawObject(S, wctx, ob, cx, cy);

  // ---- particles (dust motes + trail) ----
  wctx.fillStyle = C.grey;
  for (const m of S.motes) { const x = ((m.x - cx * m.par) % VW + VW) % VW, y = ((m.y - cy * m.par) % VH + VH) % VH; wctx.globalAlpha = m.a; wctx.fillRect(x | 0, y | 0, 1, 1); }
  wctx.fillStyle = C.hi;
  for (const t of S.trail) { if (t.life <= 0) continue; wctx.globalAlpha = Math.min(0.7, t.life * 1.6); wctx.fillRect((t.x - cx) | 0, (t.y - cy) | 0, 1, 1); }
  wctx.globalAlpha = 1;

  // ---- pulses ----
  for (const pl of S.pulses) {
    const px = pl.x - cx, py = pl.y - cy, f = 1 - pl.r / pl.max;
    const col = pl.kind === 'echo' ? C.redhi : C.hi;
    wctx.globalAlpha = Math.min(1, 0.25 + f); ring(wctx, px, py, pl.r, col);
    wctx.globalAlpha = Math.min(1, f * 0.7); ring(wctx, px, py, pl.r - 2, col, 2); ring(wctx, px, py, pl.r + 2, pl.kind === 'echo' ? C.red : C.grey, 2);
    if (pl.age < 0.25) { wctx.globalAlpha = 1 - pl.age * 4; disc(wctx, px, py, 3 + pl.age * 20, col); }
  }
  wctx.globalAlpha = 1;

  // ---- the entity ----
  const gh = S.ghost;
  if (gh.on && gh.vis > 0.02) {
    const gx = Math.round(gh.x - cx), gy = Math.round(gh.y - cy), j = (S.frame % 7 === 0) ? 1 : 0, j2 = (S.frame % 11 === 0) ? -2 : 0;
    wctx.globalAlpha = Math.min(1, gh.vis);
    rect(wctx, gx - 3 + j2, gy - 3, 6, 6, '#6e5b66');
    rect(wctx, gx - 2, gy - 2 + j, 5, 5, '#cfc5cf');
    rect(wctx, gx - 4 + j, gy - 1, 8, 1, '#762F42');
    if (S.frame % 5 < 2) rect(wctx, gx - 2, gy + 2, 5, 1, '#762F42');
    wctx.globalAlpha = 0.45; rect(wctx, gx + 2 + j2, gy - 5, 2, 2, C.red);
    wctx.globalAlpha = 1;
  }

  // ---- the operator ----
  const px = Math.round(S.p.x - cx), py = Math.round(S.p.y - cy), bob = (S.moving && (S.frame % 4 < 2)) ? -1 : 0;
  if (S.showPlayer) {
    rect(wctx, px - 3, py - 3 + bob, 6, 6, '#8d8991'); rect(wctx, px - 2, py - 2 + bob, 5, 5, C.hi); rect(wctx, px - 2, py - 2 + bob, 5, 1, '#ffffff');
    if (S.sigFlash > 0) { wctx.globalAlpha = Math.min(1, S.sigFlash * 3); rect(wctx, px - 4, py - 4 + bob, 8, 8, '#ffffff'); wctx.globalAlpha = 1; }
  }
}

function drawObject(S, w, ob, cx, cy) {
  const x = Math.round(ob.x * TILE - cx), y = Math.round(ob.y * TILE - cy);
  if (x < -90 && ob.type !== 'machine' || y < -90 && ob.type !== 'machine' || x > VW + 90 || y > VH + 90) return;
  const wx = ob.x * TILE, wy = ob.y * TILE;
  let a;
  if (ob.hidden) a = Math.max(ob.glow, ob.known ? 0.22 : 0);
  else a = Math.max(lightAt(S, wx, wy), ob.seen ? 0.22 : 0);
  if (ob.on || ob.type === 'gate' || ob.type === 'machine' || ob.type === 'exit') a = Math.max(a, ob.on ? 0.85 : 0, ob.type === 'exit' && ob.open ? 0.9 : 0);
  if (ob.type === 'decor') a = ob.hidden ? Math.max(ob.glow, ob.known ? 0.3 : 0, ob.on ? 0.9 : 0) : Math.min(1, a * 0.9);
  if (ob.type === 'machine') a = Math.max(a, 0.28);
  if (!ob.hidden && lightAt(S, wx, wy) > 0.5) ob.seen = true;
  a = Q(a); if (a <= 0) return;
  w.globalAlpha = a;
  const fl = ob.flick > 0 ? (S.frame % 2 ? 1 : 0.3) : 1;

  switch (ob.type) {
    case 'decor': {
      if (ob.kind === 'ring') {
        w.fillStyle = '#34323a';
        for (const r of [13, 25, 38]) ring(w, x, y, r, '#34323a', 2);
        for (let k = 0; k < 12; k++) { const an = k / 12 * 6.2832; w.fillRect(Math.round(x + Math.cos(an) * 38), Math.round(y + Math.sin(an) * 38), 2, 2); }
        glyph(w, 4, x, y + 28, '#3a383d');
      } else if (ob.kind === 'tally') {
        const x0 = Math.round(ob.x * TILE - cx), y0 = Math.round(ob.y * TILE - cy);
        let n = 0; w.fillStyle = '#2a282d';
        for (let g = 0; g < 4 && n < 17; g++) {
          for (let k = 0; k < 4 && n < 17; k++, n++) w.fillRect(x0 + g * 11 + k * 2, y0, 1, 4);
          if (n < 17 || g < 3) { if (g < 3 && n <= 17) { /* strike-through of a full group */ } }
          if (g < 3) for (let k = 0; k < 8; k++) w.fillRect(x0 + g * 11 + k, y0 + 3 - (k >> 1), 1, 1);
          if (g < 3) n++;
        }
      } else if (ob.kind === 'ringGlyph') {
        const lit = ob.k % 3 < S.flags.progress;
        glyph(w, ob.glyph, x, y, lit ? C.hi : '#6a666e');
        if (lit) { w.globalAlpha = 0.5; ring(w, x, y, 7, C.hi, 2); }
      }
      break;
    }
    case 'symbol': {
      rect(w, x - 6, y - 6, 12, 12, '#1d1c20'); rect(w, x - 6, y - 6, 12, 1, '#3a383d'); rect(w, x - 6, y + 5, 12, 1, '#3a383d'); rect(w, x - 6, y - 6, 1, 12, '#3a383d'); rect(w, x + 5, y - 6, 1, 12, '#3a383d');
      glyph(w, ob.glyph, x, y, ob.on ? C.hi : C.redhi);
      if (!ob.on && S.frame % 8 < 2) { w.globalAlpha = a * 0.5; ring(w, x, y, 9, C.red, 2); }
      break;
    }
    case 'terminal': {
      rect(w, x - 6, y - 4, 12, 9, '#4d4a51'); rect(w, x - 6, y - 4, 12, 1, '#9b979f'); rect(w, x - 5, y - 3, 10, 5, '#0d0c0e');
      const lit = !ob.read; w.globalAlpha = a * (lit ? fl : 0.5);
      for (let k = 0; k < 3; k++) rect(w, x - 4, y - 2 + k * 2 - 0, 2 + ((k * 3 + S.frame) % 5 === 0 ? 4 : 5) , 1, lit ? '#cfcad2' : '#555');
      w.globalAlpha = a; rect(w, x - 6, y + 5, 12, 2, '#2d2b31'); rect(w, x + 4, y + 1, 1, 1, S.frame % 10 < 5 ? C.redhi : C.red);
      break;
    }
    case 'receiver': {
      rect(w, x - 4, y - 5, 8, 13, '#3b393f'); rect(w, x - 4, y - 5, 8, 1, '#8d8991'); rect(w, x - 1, y - 11, 2, 7, '#77747A'); rect(w, x - 3, y - 12, 6, 1, '#9b979f');
      if (ob.type === 'receiver') for (let k = 0; k < 3; k++) { const lit = S.level.id === 'init' ? S.flags.syms > k : ob.on; rect(w, x - 3, y - 3 + k * 4, 6, 3, lit ? '#E4E0E6' : '#17161a'); if (S.level.id === 'init') glyph(w, k === 0 ? 1 : k === 1 ? 0 : 2, x, y - 2 + k * 4, lit ? '#17161a' : '#2c2a30', 1); }
      if (ob.flick > 0 && S.frame % 2) { w.globalAlpha = a; rect(w, x - 5, y - 6, 10, 15, '#ffffff'); }
      if (ob.on) { w.globalAlpha = a * 0.9; ring(w, x, y - 11, 4 + (S.frame % 6), C.redhi, 2); }
      break;
    }
    case 'plate': {
      rect(w, x - 6, y - 6, 12, 12, ob.on ? '#4a474e' : '#202024'); rect(w, x - 6, y - 6, 12, 1, '#77747A'); rect(w, x - 6, y + 5, 12, 1, '#3a383d');
      ring(w, x, y, 3, ob.on ? C.hi : '#55525a'); rect(w, x, y, 1, 1, ob.byGhost ? C.redhi : (ob.on ? C.hi : '#55525a'));
      break;
    }
    case 'gate': {
      const o = ob.anim, gw = ob.w, gh = ob.h, gx = Math.round(ob.x * TILE - gw / 2 - cx), gy = Math.round(ob.y * TILE - gh / 2 - cy);
      const horiz = gw > gh;
      const sl = Math.round((horiz ? gw : gh) / 2 * o);
      const col = ob.latch && ob.open ? '#5b5860' : '#77747A';
      if (horiz) { rect(w, gx, gy, gw / 2 - sl, gh, col); rect(w, gx + gw / 2 + sl, gy, gw / 2 - sl, gh, col); rect(w, gx, gy, gw / 2 - sl, 1, '#a39fa8'); rect(w, gx + gw / 2 + sl, gy, gw / 2 - sl, 1, '#a39fa8'); }
      else { rect(w, gx, gy, gw, gh / 2 - sl, col); rect(w, gx, gy + gh / 2 + sl, gw, gh / 2 - sl, col); rect(w, gx, gy, 1, gh / 2 - sl, '#a39fa8'); rect(w, gx, gy + gh / 2 + sl, 1, gh / 2 - sl, '#a39fa8'); }
      if (o < 0.9) { w.globalAlpha = a; rect(w, gx + (horiz ? gw / 2 - 1 : 0), gy + (horiz ? 0 : gh / 2 - 1), horiz ? 2 : gw, horiz ? gh : 2, ob.open ? C.hi : C.red); }
      break;
    }
    case 'fragment': {
      rect(w, x - 3, y - 4, 7, 8, '#cfcad2'); rect(w, x - 3, y - 4, 7, 1, '#fff'); for (let k = 0; k < 3; k++) rect(w, x - 2, y - 2 + k * 2, 5 - (k === 2 ? 2 : 0), 1, '#3b393f');
      if (!ob.taken && S.frame % 6 < 2) { w.globalAlpha = a; rect(w, x + 4, y - 5, 1, 1, '#fff'); }
      if (ob.taken) { w.globalAlpha = 0.35; rect(w, x - 4, y - 5, 9, 10, '#100F12'); }
      break;
    }
    case 'keypad': {
      rect(w, x - 4, y - 6, 8, 12, '#3b393f'); rect(w, x - 4, y - 6, 8, 1, '#8d8991'); rect(w, x - 3, y - 4, 6, 3, '#0d0c0e');
      for (let r = 0; r < 2; r++) for (let c = 0; c < 3; c++) rect(w, x - 3 + c * 2 + (c > 0 ? 0 : 0), y + r * 2, 1, 1, ob.on ? C.hi : '#77747A');
      rect(w, x + 2, y - 3, 1, 1, S.flags.vault ? C.hi : (S.frame % 10 < 5 ? C.redhi : C.red));
      break;
    }
    case 'pedestal': {
      rect(w, x - 6, y - 6, 13, 13, '#26242a'); rect(w, x - 6, y - 6, 13, 1, '#77747A'); rect(w, x - 6, y + 6, 13, 1, '#3a383d');
      glyph(w, ob.glyph, x, y, ob.on ? C.hi : '#9b979f');
      if (ob.on) { w.globalAlpha = a; ring(w, x, y, 10, C.hi, 2); }
      break;
    }
    case 'exit': {
      const gx = x - 12, gy = y - 12;
      rect(w, gx, gy, 24, 24, '#0a090b'); rect(w, gx, gy, 24, 1, '#77747A'); rect(w, gx, gy + 23, 24, 1, '#46434a'); rect(w, gx, gy, 1, 24, '#46434a'); rect(w, gx + 23, gy, 1, 24, '#46434a');
      for (let k = 0; k < 5; k++) rect(w, gx + 3, gy + 3 + k * 4, 18, 2, ob.open ? ((k + S.frame) % 5 === 0 ? '#fff' : '#9b979f') : '#1d1c20');
      if (!ob.open) { for (let k = -8; k <= 8; k += 1) { rect(w, x + k, y + k, 1, 1, C.red); rect(w, x + k, y - k, 1, 1, C.red); } }
      break;
    }
    case 'machine': {
      const hw = ob.w / 2, k = S.flags.ready, spin = S.frame * 0.35 * (k ? 1 : 0.15);
      rect(w, x - hw, y - hw, ob.w, ob.w, '#1a191d'); rect(w, x - hw, y - hw, ob.w, 2, '#9b979f'); rect(w, x - hw, y - hw, 2, ob.w, '#77747A'); rect(w, x + hw - 2, y - hw, 2, ob.w, '#46434a'); rect(w, x - hw, y + hw - 2, ob.w, 2, '#46434a');
      for (let r = 12; r <= 32; r += 10) { ring(w, x, y, r, k ? C.hi : '#55525a', 1); for (let q = 0; q < 8; q++) { const an = spin * (r % 20 ? -1 : 1) + q * 0.7854; rect(w, x + Math.cos(an) * r - 1, y + Math.sin(an) * r - 1, 3, 3, k ? C.hi : '#77747A'); } }
      disc(w, x, y, 7, k ? '#E4E0E6' : '#2d2b31'); disc(w, x, y, 3, k ? '#762F42' : '#100F12');
      for (let q = 0; q < 4; q++) rect(w, x - 1 + [0, hw - 5, 0, -hw + 3][q], y - 1 + [-hw + 3, 0, hw - 5, 0][q], 3, 3, S.frame % 8 < 4 ? C.redhi : C.red);
      break;
    }
  }
  w.globalAlpha = 1;
}
