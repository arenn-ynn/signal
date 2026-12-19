// In-game terminal interface: typewriter text, ordering puzzle and keypad.
export const sleep = ms => new Promise(r => setTimeout(r, ms));

export class TerminalUI {
  constructor(audio) {
    this.audio = audio;
    this.root = document.getElementById('terminal');
    this.text = document.getElementById('term-text');
    this.ui = document.getElementById('term-ui');
    this.foot = document.getElementById('term-foot');
    this.kind = null; this.onClose = null; this.auto = false;
    this.root.addEventListener('pointerdown', (e) => { if (e.target.closest('.opt,.digits,button')) return; this.key('Enter'); });
  }
  get open() { return this.kind !== null; }

  _begin(kind) {
    this.kind = kind; this.root.classList.remove('hidden');
    this.text.textContent = ''; this.ui.textContent = ''; this.foot.textContent = '';
    this.full = ''; this.i = 0; this.acc = 0; this.done = false; this.cps = 70; this.redFrom = [];
  }
  close(cb = true) {
    const fn = this.onClose; this.kind = null; this.onClose = null; this.root.classList.add('hidden');
    this.audio.key(); if (this.onExit) this.onExit(); if (cb && fn) fn();
  }

  // lines: array of strings; a line starting with "~" is rendered in red. opts: {cps, auto (no key to close), onDone}
  openText(lines, onClose, opts = {}) {
    this._begin('text'); this.onClose = onClose; this.auto = !!opts.auto; this.cps = opts.cps || 70; this.onDone = opts.onDone || null;
    this.lines = lines; this.full = lines.map(l => l.replace(/^~/, '')).join('\n');
    this.redFrom = []; let pos = 0;
    lines.forEach(l => { if (l.startsWith('~')) this.redFrom.push([pos, pos + l.length - 1]); pos += l.replace(/^~/, '').length + 1; });
    this.audio.key();
  }
  _render(n) {
    const s = this.full.slice(0, n);
    if (!this.redFrom.length) { this.text.textContent = s; return; }
    this.text.textContent = '';
    let p = 0;
    for (const [a, b] of this.redFrom) {
      if (a >= n) break;
      if (a > p) this.text.append(s.slice(p, a));
      const sp = document.createElement('span'); sp.className = 'red'; sp.textContent = s.slice(a, Math.min(b, n)); this.text.append(sp); p = Math.min(b, n);
    }
    this.text.append(s.slice(p));
  }
  _finishText() {
    this.i = this.full.length; this._render(this.i); this.done = true;
    this.foot.textContent = this.auto ? '' : '[ E ]';
    if (this.onDone) { const f = this.onDone; this.onDone = null; f(); }
  }
  tick(dt) {
    if (this.kind !== 'text' || this.done) return;
    this.acc += dt * this.cps;
    let moved = false;
    while (this.acc >= 1 && this.i < this.full.length) {
      this.acc -= 1; const ch = this.full[this.i++]; moved = true;
      if (ch === '\n') this.acc -= this.cps * 0.12; else if (ch !== ' ') this.audio.typeTick();
    }
    if (moved) this._render(this.i);
    if (this.i >= this.full.length) this._finishText();
  }

  openOrder(cfg) {
    this._begin('order'); this.cfg = cfg; this.onClose = null;
    this.full = cfg.header.join('\n'); this._render(this.full.length); this.done = true;
    this.picks = []; this.sel = 0; this._drawOrder();
  }
  _drawOrder() {
    const { options } = this.cfg; this.ui.textContent = '';
    options.forEach((t, i) => {
      const d = document.createElement('div'); d.className = 'opt' + (i === this.sel ? ' sel' : '') + (this.picks.includes(i) ? ' used' : '');
      d.textContent = t;
      d.addEventListener('click', () => { this.sel = i; this._pick(); });
      this.ui.append(d);
    });
    this.foot.textContent = this.picks.length ? this.picks.map((p, i) => `${i + 1}. ${options[p]}`).join('   ') : '[ ↑ ↓ ]  [ E ] SELECT      [ ESC ] LEAVE';
  }
  _pick() {
    if (this.picks.includes(this.sel)) return;
    this.picks.push(this.sel); this.audio.tone(440 + this.picks.length * 110, 0.25, 0.06);
    if (this.picks.length === this.cfg.options.length) {
      const ok = this.picks.every((p, i) => p === this.cfg.solution[i]);
      if (ok) { const done = this.cfg.onDone; this.close(false); done(); return; }
      this.audio.buzz(); this.foot.textContent = 'SEQUENCE CORRUPT.'; this.picks = []; setTimeout(() => this.kind === 'order' && this._drawOrder(), 900); return;
    }
    this.sel = (this.sel + 1) % this.cfg.options.length; while (this.picks.includes(this.sel)) this.sel = (this.sel + 1) % this.cfg.options.length;
    this._drawOrder();
  }

  openKeypad(cfg) {
    this._begin('keypad'); this.cfg = cfg; this.onClose = null;
    this.full = cfg.header.join('\n'); this._render(this.full.length); this.done = true;
    this.vals = new Array(cfg.digits).fill(0); this.sel = 0; this.locked = false; this._drawKeypad();
  }
  _drawKeypad(msg) {
    this.ui.textContent = '';
    const row = document.createElement('div'); row.className = 'digits';
    this.vals.forEach((v, i) => {
      const s = document.createElement('span'); s.textContent = v; if (i === this.sel) s.className = 'sel';
      s.addEventListener('click', () => { this.sel = i; this.vals[i] = (this.vals[i] + 1) % 10; this.audio.key(); this._drawKeypad(); });
      row.append(s);
    });
    this.ui.append(row);
    const b = document.createElement('button'); b.textContent = '[ ENTER ]'; b.style.display = 'block'; b.style.margin = '0 auto';
    b.addEventListener('click', () => this._submit()); this.ui.append(b);
    this.foot.textContent = msg || '[ ← → ] DIGIT   [ ↑ ↓ ] CHANGE   [ E ] CONFIRM   [ ESC ] LEAVE';
  }
  _submit() {
    if (this.locked) return;
    if (this.vals.join('') === this.cfg.answer) {
      this.locked = true; this.audio.chord([392, 494, 587], 1.4, 0.07); this._drawKeypad('ACCEPTED.');
      setTimeout(() => { if (this.kind === 'keypad') { const ok = this.cfg.onOk; this.close(false); ok(); } }, 900);
    } else { this.audio.buzz(); this.cfg.onBad && this.cfg.onBad(); this._drawKeypad('REJECTED.'); }
  }

  // Returns true when the key is consumed by the terminal.
  key(code) {
    if (!this.open) return false;
    const up = code === 'ArrowUp' || code === 'KeyW', dn = code === 'ArrowDown' || code === 'KeyS';
    const lf = code === 'ArrowLeft' || code === 'KeyA', rt = code === 'ArrowRight' || code === 'KeyD';
    const ok = code === 'Enter' || code === 'KeyE' || code === 'Space' || code === 'NumpadEnter';
    if (this.kind === 'text') {
      if (!this.done) { if (ok || code === 'Escape' || code.startsWith('Arrow')) this._finishText(); }
      else if (!this.auto && (ok || code === 'Escape')) this.close();
    } else if (this.kind === 'order') {
      const n = this.cfg.options.length;
      if (code === 'Escape') this.close(false);
      else if (up) { this.sel = (this.sel + n - 1) % n; this.audio.key(); this._drawOrder(); }
      else if (dn) { this.sel = (this.sel + 1) % n; this.audio.key(); this._drawOrder(); }
      else if (ok) this._pick();
    } else if (this.kind === 'keypad') {
      if (code === 'Escape') this.close(false);
      else if (lf) { this.sel = (this.sel + this.vals.length - 1) % this.vals.length; this.audio.key(); this._drawKeypad(); }
      else if (rt) { this.sel = (this.sel + 1) % this.vals.length; this.audio.key(); this._drawKeypad(); }
      else if (up) { this.vals[this.sel] = (this.vals[this.sel] + 1) % 10; this.audio.key(); this._drawKeypad(); }
      else if (dn) { this.vals[this.sel] = (this.vals[this.sel] + 9) % 10; this.audio.key(); this._drawKeypad(); }
      else if (ok) this._submit();
    }
    return true;
  }
}
