// The final transmission. The ONLY place the personal content from config.js is read.
import { CONFIG } from '../config.js';
import { sleep } from './ui.js';

const clean = (s) => String(s ?? '').replace(/\r\n?/g, '\n');
const has = (s) => clean(s).trim().length > 0;

export async function runEnding(api) {
  const final = document.getElementById('final');
  const txt = document.getElementById('final-text');
  const end = document.getElementById('final-end');
  const scroll = document.getElementById('final-scroll');
  let skip = false;
  const onKey = () => { skip = true; };
  window.addEventListener('keydown', onKey); window.addEventListener('pointerdown', onKey);

  const wait = async (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) await sleep(40); };
  const type = async (str, cps = 30, { skippable = true, tick = true } = {}) => {
    skip = false; const node = document.createTextNode(''); txt.append(node); let i = 0;
    while (i < str.length) {
      if (skippable && skip) { node.nodeValue = str; i = str.length; break; }
      const ch = str[i++]; node.nodeValue = str.slice(0, i);
      if (tick && ch.trim()) api.audio.typeTick();
      scroll.scrollTop = scroll.scrollHeight;
      let d = 1000 / cps; if (ch === '.' || ch === '!' || ch === '?') d *= 8; else if (ch === ',' || ch === ';' || ch === ':') d *= 4; else if (ch === '\n') d *= 3.5;
      await sleep(d);
    }
    node.nodeValue = str; scroll.scrollTop = scroll.scrollHeight; skip = false;
  };
  const clear = async () => { txt.style.transition = 'opacity 1.2s'; txt.style.opacity = '0'; await sleep(1300); txt.textContent = ''; txt.style.opacity = '1'; };

  // 1 — the game stops behaving like a game: distortion, grain and sound drain away
  api.begin();
  api.audio.swell(12);
  await api.tween(9000, (t) => { api.fx.mul = 1 - t; api.setFade(0.965 * t, 0); });
  api.fx.mul = 0; api.audio.setMood(0.1, 6);
  await wait(1200);

  // 2 — system message
  final.classList.remove('hidden');
  await type('SYSTEM MESSAGE\n\nALL TRANSMISSIONS RECEIVED.\n\nOPERATOR: COMPLETE.\n\nYOU MAY NOW DISCONNECT.', 22, { skippable: false });
  await wait(3200); await clear();
  await wait(900);
  await type('WAIT.\n\nONE LAST MESSAGE.', 14, { skippable: false });
  await wait(3000); await clear();
  await wait(1400);

  // 3 — the personal message, loaded live from config.js
  let msg = clean(CONFIG.personalMessage).replace(/^(?:[ \t]*\n)+/, '').replace(/\s+$/, '');
  if (has(CONFIG.recipientName)) await type(clean(CONFIG.recipientName).trim() + '\n\n', 18, { skippable: true });
  if (msg) await type(msg, 30);
  if (has(CONFIG.additionalMessage)) {
    await wait(700);
    await type('\n\n' + clean(CONFIG.additionalMessage).replace(/^\n+/, '').replace(/\s+$/, ''), 30);
  }
  await wait(900);

  // 4 — signature, date, close
  const line = (cls, html) => { const d = document.createElement('div'); d.className = 'line ' + (cls || ''); d.textContent = html; end.append(d); requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('on'))); scroll.scrollTop = scroll.scrollHeight; return d; };
  if (has(CONFIG.finalSignature)) { line('', clean(CONFIG.finalSignature).trim()); await wait(1600); }
  if (has(CONFIG.relationshipDate)) { line('dim', clean(CONFIG.relationshipDate).trim()); await wait(1600); }
  line('dim', 'END OF TRANSMISSION.'); await wait(2600);

  await new Promise((resolve) => {
    const b = document.createElement('button'); b.textContent = 'DISCONNECT'; b.style.opacity = '0'; b.style.transition = 'opacity 1.6s';
    end.append(b); requestAnimationFrame(() => requestAnimationFrame(() => { b.style.opacity = '1'; })); scroll.scrollTop = scroll.scrollHeight;
    b.addEventListener('click', resolve, { once: true }); b.focus({ preventScroll: true });
  });

  // 5 — closed
  api.audio.key();
  final.style.transition = 'opacity 1.4s'; final.style.opacity = '0'; await sleep(1500);
  txt.textContent = ''; end.textContent = '';
  final.style.opacity = '1';
  txt.style.textAlign = 'center'; scroll.style.paddingTop = '38vh';
  await type('CONNECTION CLOSED.\n\nTHANK YOU FOR RECEIVING.', 16, { skippable: false });
  window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onKey);
  api.finished();
}
