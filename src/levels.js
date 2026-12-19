// Level data and puzzle logic. Chapters I–V of the facility.
// Coordinates for objects are in TILE units; x/y refer to the object's centre (tile n spans n .. n+1, so 21.5 is the middle of tile 21).
import { TILE } from './render.js';

class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.a = []; for (let y = 0; y < h; y++) this.a.push(new Array(w).fill(' ')); }
  _set(x, y, w, h, ch) { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (i >= 0 && j >= 0 && i < this.w && j < this.h) this.a[j][i] = ch; }
  floor(x, y, w, h) { this._set(x, y, w, h, '.'); return this; }
  hid(x, y, w, h) { this._set(x, y, w, h, 'h'); return this; }
  block(x, y, w, h) { this._set(x, y, w, h, '#'); return this; }
  circle(cx, cy, r) {
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) if ((i + 0.5 - cx) ** 2 + (j + 0.5 - cy) ** 2 <= r * r) this.a[j][i] = '.';
    return this;
  }
  solidify() {
    const { w, h, a } = this, n = a.map(r => r.slice());
    const has = (i, j, set) => { for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const x = i + di, y = j + dj; if (x >= 0 && y >= 0 && x < w && y < h && set.includes(a[y][x])) return true; } return false; };
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (a[j][i] === ' ' && has(i, j, ['.'])) n[j][i] = '#';
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) if (n[j][i] === ' ' && has(i, j, ['h'])) n[j][i] = 'H';
    this.a = n; return this;
  }
}

const o = (type, id, x, y, extra = {}) => ({ type, id, x, y, w: 8, h: 8, hidden: false, ...extra });
const gate = (id, tx, ty, tw, th, extra = {}) => ({ type: 'gate', id, x: tx + tw / 2, y: ty + th / 2, w: tw * TILE, h: th * TILE, solid: true, open: false, hidden: false, ...extra });
const exitObj = (id, x, y) => ({ type: 'exit', id, x, y, w: 2 * TILE, h: 2 * TILE, open: false, hidden: false });

const SEQ_GLYPHS = [1, 2, 0]; // chapter IV: triangle, square, circle

export const LEVELS = [
  // ======================================================= I — INITIALIZATION
  {
    id: 'init', roman: 'I', title: 'INITIALIZATION', base: 0.2, light: 36, ghost: false, seed: 11,
    build() {
      const g = new Grid(48, 34);
      g.floor(14, 10, 14, 11).hid(8, 14, 6, 3).hid(20, 4, 3, 6).hid(20, 21, 3, 6).hid(28, 14, 10, 3)
        .floor(38, 11, 8, 9).floor(40, 10, 3, 1).floor(38, 5, 8, 5).solidify();
      return {
        grid: g, start: { x: 21.5, y: 15.5 },
        objects: [
          o('decor', 'ring', 21.5, 15.5, { kind: 'ring' }),
          o('decor', 'tally', 14.4, 9.6, { kind: 'tally' }),
          o('symbol', 'sW', 9.5, 15.5, { glyph: 0, hidden: true, use: true, prompt: 'TOUCH' }),
          o('symbol', 'sN', 21.5, 5.5, { glyph: 1, hidden: true, use: true, prompt: 'TOUCH' }),
          o('symbol', 'sS', 21.5, 25.5, { glyph: 2, hidden: true, use: true, prompt: 'TOUCH' }),
          o('receiver', 'rcv', 41.5, 13.2, { w: 10, h: 14, use: true, prompt: 'LISTEN', pulses: true }),
          gate('g1', 40, 10, 3, 1),
          o('terminal', 't1', 41.5, 6.6, { w: 10, h: 8, use: true, prompt: 'READ' }),
          exitObj('ex', 44, 6.2),
        ],
        conduits: [],
      };
    },
    init(G) { G.flags = { syms: 0, powered: false, read: false }; },
    interact(G, ob) {
      const f = G.flags;
      if (ob.type === 'symbol') {
        ob.on = true; f.syms++; G.audio.tone([330, 392, 494][ob.glyph], 1.4, 0.12); G.kick(0.1); G.progress();
        if (f.syms === 3) G.say('THREE MARKS ANSWER.');
      } else if (ob.type === 'receiver') {
        if (f.powered) G.say('ONLINE.'); else if (f.syms < 3) G.say('NO CARRIER.'); else G.say('IT LISTENS.');
        G.audio.key();
      } else if (ob.id === 't1') {
        G.openText(['CONNECTION ESTABLISHED', '', 'SOURCE: UNKNOWN', 'DISTANCE: 0', 'STATUS: LISTENING'], () => { if (!f.read) { f.read = true; G.setOpen(G.obj('ex'), true); G.progress(); } });
      }
    },
    canUse(G, ob) { return ob.type === 'symbol' ? !ob.on : true; },
    pulse(G, ob, kind) {
      const f = G.flags;
      if (ob.type !== 'receiver') return;
      ob.flick = 1;
      if (kind === 'echo' && f.syms >= 3 && !f.powered) {
        f.powered = true; ob.on = true; G.audio.power(); G.shake(2, 0.8); G.kick(0.2); G.say('TRANSMITTER ONLINE.');
        setTimeout(() => { G.setOpen(G.obj('g1'), true); G.progress(); }, 1200);
      }
    },
    hints(G) {
      const f = G.flags;
      if (!G.stats.signals) return ['[ SPACE ]', 'EMIT.'];
      if (f.syms < 3) return ['NOT EVERY WALL IS A WALL UNTIL SOMETHING CALLS TO IT.', 'THREE MARKS. THREE ROOMS. FOLLOW WHERE THE SIGNAL REACHES.'];
      if (!f.powered) return ['THE RECEIVER LISTENS. IT HAS NOT HEARD YOU YET.', 'EMIT NEAR THE RECEIVER. THEN WAIT. SOMETHING ANSWERS.'];
      if (!f.read) return ['THE DOOR IS OPEN.', 'THE TERMINAL.'];
      return null;
    },
  },

  // ======================================================= II — THE ECHO
  {
    id: 'echo', roman: 'II', title: 'THE ECHO', base: 0.22, light: 40, ghost: true, seed: 23,
    build() {
      const g = new Grid(60, 34);
      g.floor(2, 2, 7, 7).floor(9, 4, 29, 3).floor(19, 7, 3, 11).floor(7, 17, 15, 3).floor(2, 15, 5, 7)
        .floor(13, 7, 3, 5).floor(35, 7, 3, 14).floor(28, 15, 7, 3).floor(23, 13, 5, 7)
        .floor(38, 16, 8, 3).floor(46, 14, 7, 7).floor(28, 7, 3, 6).floor(35, 21, 3, 8).floor(31, 26, 11, 6).solidify();
      return {
        grid: g, start: { x: 5.5, y: 5.5 },
        objects: [
          o('decor', 'tally', 3.3, 1.6, { kind: 'tally' }),
          o('plate', 'p1', 4.5, 18.5, { w: 10, h: 10 }),
          o('plate', 'p2a', 25.5, 16.5, { w: 10, h: 10 }),
          o('plate', 'p2b', 49.5, 17.5, { w: 10, h: 10 }),
          gate('g1', 26, 4, 1, 3),
          gate('g2', 35, 23, 3, 1),
          o('terminal', 'tx2', 36.5, 29.4, { w: 12, h: 8, use: true, prompt: 'TRANSMITTER', kind: 'tx' }),
          exitObj('ex', 40, 29),
        ],
        conduits: [
          { plate: 'p1', gate: 'g1', path: [[4.5, 18.5], [20.5, 18.5], [20.5, 5.5], [26, 5.5]] },
          { plate: 'p2a', gate: 'g2', path: [[25.5, 16.5], [36.2, 16.5], [36.2, 23.5]] },
          { plate: 'p2b', gate: 'g2', path: [[49.5, 17.5], [36.8, 17.5], [36.8, 23.5]] },
        ],
      };
    },
    init(G) { G.flags = { ghostSeen: false, g1: false, g2: false, read: false }; G.plateT = { p1: -9, p2a: -9, p2b: -9 }; G.plateOn = { p1: false, p2a: false, p2b: false }; },
    update(G, dt) {
      const f = G.flags;
      // plates: active while the operator OR the entity stands on them (short grace so brief overlaps count)
      for (const id of ['p1', 'p2a', 'p2b']) {
        const p = G.obj(id);
        const dp = Math.hypot(G.player.x - p.x * TILE, G.player.y - p.y * TILE), dg = G.ghost.on ? Math.hypot(G.ghost.x - p.x * TILE, G.ghost.y - p.y * TILE) : 99;
        const now = dp < 7 || dg < 7; if (now) G.plateT[id] = G.T;
        const act = G.T - G.plateT[id] < 0.6;
        if (act !== G.plateOn[id]) { G.plateOn[id] = act; G.audio.plate(act); }
        p.on = act; p.byGhost = dg < 7;
      }
      const g1 = G.obj('g1'), g2 = G.obj('g2');
      if (G.plateOn.p1 !== g1.open) { G.setOpen(g1, G.plateOn.p1, true); if (G.plateOn.p1 && G.ghost.on && G.obj('p1').byGhost) G.progress(); }
      if (!g2.open && G.plateOn.p2a && G.plateOn.p2b) { G.setOpen(g2, true); G.progress(); G.say('LATCHED.'); }
      if (!f.ghostSeen && G.ghost.on && G.ghost.moving && Math.hypot(G.ghost.x - G.player.x, G.ghost.y - G.player.y) < 200) { f.ghostSeen = true; G.say('SOMETHING MOVES.'); G.progress(); }
    },
    interact(G, ob) {
      if (ob.id === 'tx2') {
        G.openText(['ENTITY DETECTED', '', 'MOVEMENT PATTERN: IDENTICAL', 'RESPONSE DELAY: 17 SECONDS', '', 'CLASSIFICATION: UNKNOWN'], () => { if (!G.flags.read) { G.flags.read = true; G.setOpen(G.obj('ex'), true); G.progress(); } });
      }
    },
    hints(G) {
      const f = G.flags;
      if (!f.ghostSeen) return ['WAIT. SOMETHING IS BEING REPLAYED.', 'IT STANDS WHERE YOU WOKE. IT WILL MOVE WHEN IT IS TIME.'];
      if (!G.obj('g1').everOpened) return ['A DOOR THAT WANTS WEIGHT. YOU CANNOT STAND IN TWO PLACES.', 'STAND ON THE PLATE. WALK TO THE DOOR. WATCH THE ONE BEHIND YOU.'];
      if (!G.obj('g2').open) return ['TWO PLATES. ONE OF YOU. TWO MOMENTS.', 'STAND ON ONE PLATE. GO TO THE OTHER. WAIT FOR THE ENTITY TO ARRIVE.'];
      return null;
    },
  },

  // ======================================================= III — THE ARCHIVE
  {
    id: 'archive', roman: 'III', title: 'THE ARCHIVE', base: 0.24, light: 44, ghost: true, seed: 37,
    build() {
      const g = new Grid(60, 36);
      g.floor(2, 13, 8, 8).floor(10, 15, 4, 4).floor(14, 5, 30, 26);
      [[17, 9, 9, 2], [29, 9, 10, 2], [17, 14, 6, 2], [26, 14, 12, 2], [17, 19, 10, 2], [30, 19, 9, 2], [17, 24, 12, 2], [32, 24, 7, 2]].forEach(r => g.block(...r));
      g.floor(44, 16, 1, 3).floor(45, 12, 10, 12).solidify();
      return {
        grid: g, start: { x: 5.5, y: 16.5 },
        objects: [
          o('fragment', 'f17', 15.5, 7.5, { stamp: 17, hidden: true, use: true, prompt: 'RECOVER' }),
          o('fragment', 'f34', 41.5, 12.5, { stamp: 34, hidden: true, use: true, prompt: 'RECOVER' }),
          o('fragment', 'f51', 24.5, 17.5, { stamp: 51, hidden: true, use: true, prompt: 'RECOVER' }),
          o('fragment', 'f85', 41.5, 27.5, { stamp: 85, hidden: true, use: true, prompt: 'RECOVER' }),
          o('terminal', 'idx', 28.5, 28.5, { w: 12, h: 8, use: true, prompt: 'INDEX', kind: 'index' }),
          o('keypad', 'pad', 43.4, 15.2, { w: 8, h: 10, use: true, prompt: 'KEY' }),
          gate('vg', 44, 16, 1, 3),
          o('terminal', 'rec', 50.5, 17.5, { w: 12, h: 8, use: true, prompt: 'READ' }),
          exitObj('ex', 53, 21),
        ],
        conduits: [],
      };
    },
    init(G) { G.flags = { frags: {}, count: 0, msg: false, vault: false, read: false, wrong: 0 }; },
    canUse(G, ob) { return ob.type === 'fragment' ? !ob.taken : true; },
    interact(G, ob) {
      const f = G.flags;
      const TXT = { 17: 'IF YOU CAN READ THIS,', 34: 'YOU HAVE ALREADY', 51: 'BEEN HERE.', 85: 'OPERATOR_000 // END OF LOG' };
      if (ob.type === 'fragment') {
        ob.taken = true; f.frags[ob.stamp] = true; f.count++; G.progress(); G.setFrag(f.count, 4);
        const t = TXT[ob.stamp].split('').map((ch, i) => (ch !== ' ' && ch !== '/' && ch !== '_' && ch !== ',' && ch !== '.' && ((i * 7 + ob.stamp) % 9 === 0)) ? '█' : ch).join('');
        G.openText(['TRANSMISSION FRAGMENT', '', `STAMP: ${ob.stamp}`, '', t, '', f.count < 4 ? `[ ${f.count} / 4 RECOVERED ]` : '[ 4 / 4 RECOVERED ]']);
      } else if (ob.id === 'idx') {
        if (f.count < 4) G.openText(['ARCHIVE INDEX', '', `ENTRIES RECOVERED: ${f.count} / 4`, '', 'MESSAGE: CORRUPTED', 'VAULT: SEALED']);
        else if (!f.msg) {
          G.openOrder({
            header: ['ARCHIVE INDEX', '', 'MESSAGE: CORRUPTED', 'REASSEMBLE THE LINES IN THEIR ORIGINAL ORDER.', ''],
            options: ['BEEN HERE.', 'IF YOU CAN READ THIS,', 'YOU HAVE ALREADY'],
            solution: [1, 2, 0],
            onDone: () => { f.msg = true; G.progress(); G.openText(['MESSAGE RESTORED', '', 'IF YOU CAN READ THIS,', 'YOU HAVE ALREADY BEEN HERE.', '', 'STAMPS ON FILE:', '17   34   51   --   85', '', 'VAULT: SEALED. ONE ENTRY IS MISSING.']); },
          });
        } else G.openText(['ARCHIVE INDEX', '', 'IF YOU CAN READ THIS,', 'YOU HAVE ALREADY BEEN HERE.', '', 'STAMPS ON FILE:', '17   34   51   --   85', '', 'VAULT: SEALED. ONE ENTRY IS MISSING.']);
      } else if (ob.type === 'keypad') {
        if (f.vault) { G.say('OPEN.'); return; }
        const seq = f.count === 4 ? '17   34   51   ??   85' : 'SEQUENCE UNKNOWN';
        G.openKeypad({
          header: ['VAULT 01', '', 'STAMP SEQUENCE:', seq, '', f.count === 4 ? 'ENTER THE MISSING STAMP.' : 'RECOVER ALL FRAGMENTS.'],
          digits: 2, answer: '68',
          onOk: () => { f.vault = true; G.setOpen(G.obj('vg'), true); G.progress(); },
          onBad: () => { f.wrong++; },
        });
      } else if (ob.id === 'rec') {
        G.openText(['ARCHIVE COMPLETE', '', 'RECORD 001   OPERATOR_000', 'RECORD 002   OPERATOR_000', 'RECORD 003   OPERATOR_000', 'RECORD 004   OPERATOR_000', 'RECORD 005   OPERATOR_000', 'RECORD 006   OPERATOR_000', '', 'NUMBER OF OPERATORS: 1', 'NUMBER OF TRANSMISSIONS: 000'], () => { if (!f.read) { f.read = true; G.setOpen(G.obj('ex'), true); G.progress(); } });
      }
    },
    hints(G) {
      const f = G.flags;
      if (!G.stats.signals) return ['[ SPACE ]', 'THE RACKS HIDE WHAT THEY HOLD.'];
      if (f.count < 4) return ['THE ARCHIVE KEEPS FOUR PIECES IN ITS SHELVES. LISTEN ALONG THE AISLES.', 'THEY FLICKER WHEN YOU ARE NEAR. EMIT, THEN LOOK.'];
      if (!f.msg) return ['THE INDEX CAN PUT THE WORDS BACK IN ORDER.', 'READ THEM ALOUD. WHICH LINE BEGINS?'];
      if (!f.vault) return ['THE STAMPS FOLLOW A RULE. ONE IS MISSING.', 'EACH STAMP GROWS BY THE SAME AMOUNT.'];
      return null;
    },
  },

  // ======================================================= IV — THE SOURCE
  {
    id: 'source', roman: 'IV', title: 'THE SOURCE', base: 0.3, light: 46, ghost: true, seed: 53,
    build() {
      const g = new Grid(64, 64);
      g.circle(32.5, 30.5, 20).floor(30, 50, 5, 11).block(29, 27, 7, 7).solidify();
      const objs = [
        o('machine', 'machine', 32.5, 30.5, { w: 7 * TILE, h: 7 * TILE, use: true, prompt: 'INITIATE' }),
        o('pedestal', 'pN', 32.5, 18.5, { glyph: 0, w: 10, h: 10, use: true, prompt: 'TOUCH' }),
        o('pedestal', 'pE', 44.5, 30.5, { glyph: 2, w: 10, h: 10, use: true, prompt: 'TOUCH' }),
        o('pedestal', 'pW', 20.5, 30.5, { glyph: 1, w: 10, h: 10, use: true, prompt: 'TOUCH' }),
      ];
      const cx = 32.5, cy = 30.5;
      for (let k = 0; k < 9; k++) {
        const a = -Math.PI / 2 + k * (Math.PI * 2 / 9);
        objs.push(o('decor', 'rg' + k, cx + Math.cos(a) * 8.2, cy + Math.sin(a) * 8.2, { kind: 'ringGlyph', glyph: SEQ_GLYPHS[k % 3], k, hidden: true, w: 8, h: 8 }));
      }
      return { grid: g, start: { x: 32.5, y: 59.5 }, objects: objs, conduits: [] };
    },
    init(G) { G.flags = { progress: 0, ready: false, ring: false, done: false }; },
    interact(G, ob) {
      const f = G.flags;
      if (ob.type === 'pedestal') {
        if (ob.on) return;
        if (ob.glyph === SEQ_GLYPHS[f.progress]) {
          ob.on = true; f.progress++; G.progress(); G.audio.tone([262, 330, 392][f.progress - 1] * 1, 1.6, 0.13); G.kick(0.12); G.shake(1, 0.4);
          if (f.progress === 3) { f.ready = true; G.audio.power(); G.shake(2.5, 1.2); G.say('THE MACHINE AWAKENS.'); }
        } else {
          for (const p of G.objs) if (p.type === 'pedestal') p.on = false;
          f.progress = 0; G.audio.buzz(); G.shake(1.5, 0.4); G.kick(0.2); G.say('SEQUENCE REJECTED.');
        }
      } else if (ob.type === 'machine') {
        if (!f.ready) { G.say('IT WAITS FOR AN ORDER.'); G.audio.key(); return; }
        if (!f.done) { f.done = true; G.cutscene('source'); }
      }
    },
    canUse(G, ob) { return ob.type === 'pedestal' ? !ob.on : true; },
    hints(G) {
      const f = G.flags;
      if (!G.stats.signalsHere) return ['[ SPACE ]', 'THE FLOOR REMEMBERS SOMETHING.'];
      if (f.progress < 3) return ['THE RING ON THE FLOOR REPEATS ITSELF. READ ONE TURN OF IT.', 'START AT THE TOP. FOLLOW THE HANDS OF A CLOCK. TOUCH THE PEDESTALS IN THAT ORDER.'];
      return ['THE MACHINE IS READY.', null];
    },
  },

  // ======================================================= V — RECEPTION
  {
    id: 'reception', roman: 'V', title: 'RECEPTION', base: 0.14, light: 64, ghost: true, seed: 71,
    build() {
      const g = new Grid(48, 34);
      g.floor(14, 10, 14, 11).floor(20, 21, 3, 9).solidify();
      return {
        grid: g, start: { x: 21.5, y: 28.5 },
        objects: [
          o('decor', 'ring', 21.5, 15.5, { kind: 'ring' }),
          o('decor', 'tally', 14.4, 9.6, { kind: 'tally' }),
          o('terminal', 't5', 21.5, 15.5, { w: 12, h: 8, use: true, prompt: 'READ' }),
          o('receiver', 'rcv5', 21.5, 11.4, { w: 12, h: 14, use: true, prompt: 'ACTIVATE', pulses: true }),
        ],
        conduits: [],
      };
    },
    init(G) { G.flags = { read: false, armed: false, done: false }; },
    interact(G, ob) {
      const f = G.flags;
      if (ob.id === 't5') {
        G.openText(['TRANSMISSION #000', '', 'RECIPIENT: UNKNOWN', '', 'MESSAGE:', '', "I DON'T KNOW IF ANYONE", 'WILL EVER RECEIVE THIS.', '', 'BUT IF YOU ARE HERE,', 'THEN SOMETHING WORKED.'], () => { if (!f.read) { f.read = true; G.progress(); } });
      } else if (ob.id === 'rcv5') {
        if (!f.read) { G.say('IT HAS NOTHING TO SEND YET.'); G.audio.key(); return; }
        if (!f.armed) { f.armed = true; ob.on = true; G.audio.power(); G.shake(1.5, 0.8); G.say('RECEIVER ARMED. SOMETHING MUST ANSWER.'); G.progress(); }
        else G.say('WAITING.');
      }
    },
    pulse(G, ob, kind) {
      const f = G.flags;
      if (ob.type !== 'receiver') return;
      ob.flick = 1;
      if (kind === 'echo' && f.armed && !f.done) { f.done = true; G.audio.power(); G.progress(); setTimeout(() => G.openText(['CONNECTION ESTABLISHED.', '', 'EXTERNAL RECEIVER DETECTED.', '', 'WAITING FOR RESPONSE.'], () => G.cutscene('ending')), 900); }
    },
    hints(G) {
      const f = G.flags;
      if (!f.read) return ['THE TERMINAL IS WHERE YOU WOKE.', 'THE ROOM HAS ONLY ONE THING TO SAY.'];
      if (!f.armed) return ['THE RECEIVER IS AT THE FAR WALL.', 'ACTIVATE IT.'];
      return ['EMIT NEAR THE RECEIVER. THEN BE PATIENT.', 'IT NEEDS TO BE ANSWERED. THE ANSWER ARRIVES LATE.'];
    },
  },
];
