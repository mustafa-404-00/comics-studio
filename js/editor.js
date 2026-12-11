import { S, mk, commit } from './state.js';
const $ = s => document.querySelector(s);

const ui = document.createElement('div');
ui.id = 'ed'; ui.hidden = true;
ui.innerHTML = `
<div class="ed-stage"><div class="ed-layer"><canvas id="edc"></canvas><canvas id="edm"></canvas></div></div>
<div class="ed-top glass">
  <button class="ic" data-e="close" aria-label="إغلاق"><i data-lucide="x"></i></button>
  <span class="ed-title">المحرر</span>
  <button class="ic" data-e="undo" aria-label="رجوع"><i data-lucide="undo-2"></i></button>
  <button class="ic" data-e="redo" aria-label="تقدم"><i data-lucide="redo-2"></i></button>
  <button class="ed-save" data-e="save">حفظ</button>
</div>
<div class="ed-hint" id="edh" hidden></div>
<div class="ed-rail glass">
  <button data-t="erase"><i data-lucide="eraser"></i>ممحاة ذكية</button>
  <button data-t="clone"><i data-lucide="stamp"></i>ختم</button>
  <button data-t="brush"><i data-lucide="brush"></i>فرشاة</button>
  <button data-t="pick"><i data-lucide="pipette"></i>قطارة</button>
  <button data-t="text"><i data-lucide="type"></i>نص</button>
</div>
<div class="ed-sheet glass">
  <label>الحجم<input type="range" id="eds" min="4" max="200" value="40"></label>
  <input type="color" id="edcol" value="#ffffff" aria-label="اللون">
  <button class="ed-chip" id="edsrc">حدد المصدر</button>
  <button class="ed-go" id="edgo">امسح</button>
</div>`;
document.body.append(ui);

const c = $('#edc'), m = $('#edm');
const g = c.getContext('2d', { willReadFrequently: true }), mg = m.getContext('2d', { willReadFrequently: true });
const stage = ui.querySelector('.ed-stage'), layer = ui.querySelector('.ed-layer');
let page, tool = 'erase', hist = [], fut = [], dirty = false, T = null;
let view = { s: 1, x: 0, y: 0 }, src = null, off = null, picking = false, last = null, base = null, ms = null;

const hint = t => { $('#edh').textContent = t || ''; $('#edh').hidden = !t; };
const busy = v => ui.classList.toggle('busy', v);
const size = () => +$('#eds').value;
const toBlob = (k, t, q) => new Promise(r => k.toBlob(r, t, q));

/* الفتح والعرض */
async function open(i) {
  page = S.pages[i]; if (!page) return;
  const b = await createImageBitmap(page.blob);
  c.width = m.width = b.width; c.height = m.height = b.height;
  g.drawImage(b, 0, 0); b.close();
  hist = []; fut = []; dirty = false; src = off = null;
  ui.hidden = false; fit(); T?.reset(); setTool('erase');
  hist.push(await toBlob(c));
}
function fit() {
  const r = stage.getBoundingClientRect();
  view.s = Math.min(r.width / c.width, r.height / c.height) * .92;
  view.x = (r.width - c.width * view.s) / 2; view.y = (r.height - c.height * view.s) / 2; show();
}
const show = () => layer.style.transform = `translate(${view.x}px,${view.y}px) scale(${view.s})`;
addEventListener('resize', () => !ui.hidden && fit());

/* الرجوع والتقدم */
async function snap() { hist.push(await toBlob(c)); if (hist.length > 30) hist.splice(1, 1); fut = []; }
async function markDirty() { dirty = true; await snap(); }
async function restore(b) { const im = await createImageBitmap(b); g.clearRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); im.close(); }
async function undo() { if (hist.length < 2) return; fut.push(hist.pop()); await restore(hist.at(-1)); }
async function redo() { if (!fut.length) return; const b = fut.pop(); hist.push(b); await restore(b); }

/* اللمس: صباع للرسم، صباعين للتقريب والتحريك */
const pts = new Map(); let pinch = null;
const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
const toImg = e => { const r = c.getBoundingClientRect();
  return { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height }; };

stage.onpointerdown = e => {
  stage.setPointerCapture(e.pointerId); pts.set(e.pointerId, e);
  if (pts.size === 2) { cancel(); const [a, b] = [...pts.values()]; pinch = { d: dist(a, b), m: mid(a, b), v: { ...view } }; }
  else if (pts.size === 1) start(toImg(e));
};
stage.onpointermove = e => {
  if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, e);
  if (pinch && pts.size === 2) {
    const [a, b] = [...pts.values()], k = dist(a, b) / pinch.d, q = mid(a, b), r = stage.getBoundingClientRect();
    view.s = Math.min(20, Math.max(.05, pinch.v.s * k));
    const f = view.s / pinch.v.s;
    view.x = q.x - r.left - (pinch.m.x - r.left - pinch.v.x) * f;
    view.y = q.y - r.top - (pinch.m.y - r.top - pinch.v.y) * f; show();
  } else if (last) move(toImg(e));
};
stage.onpointerup = stage.onpointercancel = e => {
  pts.delete(e.pointerId); if (pts.size < 2) pinch = null;
  if (!pts.size && last) end();
};

/* الأدوات */
function copy() { const k = document.createElement('canvas'); k.width = c.width; k.height = c.height; k.getContext('2d').drawImage(c, 0, 0); return k; }
function start(p) {
  if (tool === 'text') { last = p; return T?.down(p); }
  if (tool === 'pick') {
    const d = g.getImageData(p.x | 0, p.y | 0, 1, 1).data;
    $('#edcol').value = '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
    return setTool('brush');
  }
  if (tool === 'clone') {
    if (picking || !src) { src = p; off = null; picking = false; return hint('المصدر اتحدد، ارسم مكان ما عاوز تنسخ'); }
    if (!off) off = { x: src.x - p.x, y: src.y - p.y };
    base = copy();
  }
  if (tool === 'erase') ms = mg.getImageData(0, 0, m.width, m.height);
  last = p; dab(p, p);
}
function move(p) { if (tool === 'text') T?.move(p); else dab(last, p); last = p; }
async function end() {
  last = null;
  if (tool === 'text' || tool === 'erase') return;
  await markDirty();
}
function cancel() {
  if (!last) return; last = null;
  if (tool === 'text') return;
  if (tool === 'erase') mg.putImageData(ms, 0, 0); else restore(hist.at(-1));
}
function dab(a, b) {
  const r = size() / 2;
  if (tool === 'clone') {
    const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (r / 3)));
    for (let i = 1; i <= n; i++) {
      const x = a.x + (b.x - a.x) * i / n, y = a.y + (b.y - a.y) * i / n;
      g.save(); g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.clip();
      g.drawImage(base, -off.x, -off.y); g.restore();
    }
    return;
  }
  const k = tool === 'erase' ? mg : g;
  k.strokeStyle = tool === 'erase' ? '#ff2d55' : $('#edcol').value;
  k.lineWidth = r * 2; k.lineCap = k.lineJoin = 'round';
  k.beginPath(); k.moveTo(a.x, a.y); k.lineTo(b.x, b.y); k.stroke();
}

/* الممحاة الذكية: بتملا المكان من الألوان اللي حواليه طبقة ورا طبقة */
function fill() {
  const W = m.width, H = m.height, md = mg.getImageData(0, 0, W, H).data;
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
    if (md[(y * W + x) * 4 + 3]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return false;
  const P = 6; x0 = Math.max(0, x0 - P); y0 = Math.max(0, y0 - P); x1 = Math.min(W - 1, x1 + P); y1 = Math.min(H - 1, y1 + P);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, img = g.getImageData(x0, y0, w, h), d = img.data, known = new Uint8Array(w * h);
  let todo = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (md[((y + y0) * W + x + x0) * 4 + 3]) todo.push(i); else known[i] = 1;
  }
  const filled = todo.slice();
  while (todo.length) {
    const next = [], done = [];
    for (const i of todo) {
      const x = i % w, y = (i / w) | 0; let r = 0, gg = 0, b = 0, s = 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
        const j = Y * w + X; if (!known[j]) continue;
        const k = 1 / (dx * dx + dy * dy), o = j * 4; r += d[o] * k; gg += d[o + 1] * k; b += d[o + 2] * k; s += k;
      }
      if (s) { const o = i * 4; d[o] = r / s; d[o + 1] = gg / s; d[o + 2] = b / s; d[o + 3] = 255; done.push(i); } else next.push(i);
    }
    if (!done.length) break;
    done.forEach(i => known[i] = 1); todo = next;
  }
  for (let t = 0; t < 2; t++) for (const i of filled) {
    const x = i % w, y = (i / w) | 0, o = i * 4;
    for (let ch = 0; ch < 3; ch++) { let s = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; s += d[(Y * w + X) * 4 + ch]; n++; }
      d[o + ch] = s / n + (t ? (Math.random() - .5) * 5 : 0); }
  }
  g.putImageData(img, x0, y0); mg.clearRect(0, 0, W, H); return true;
}
$('#edgo').onclick = async () => {
  busy(true); hint('بيمسح...'); await new Promise(r => setTimeout(r, 30));
  if (fill()) { await markDirty(); hint(''); } else hint('لوّن على الحتة اللي عاوز تمسحها الأول');
  busy(false);
};

function setTool(t) {
  tool = t;
  ui.querySelectorAll('[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  ui.querySelector('.ed-sheet').hidden = t === 'text';
  $('#edgo').hidden = t !== 'erase'; $('#edsrc').hidden = t !== 'clone'; $('#edcol').hidden = t !== 'brush';
  T?.activate(t === 'text');
  hint({ erase: 'لوّن على اللي عاوز تمسحه، وبعدين دوس امسح', clone: src ? 'ارسم عشان تنسخ' : 'المس مكان المصدر الأول',
    brush: 'ارسم باللون المختار', pick: 'المس أي مكان تاخد لونه', text: 'اكتب النص تحت، واسحبه بصباعك لمكانه' }[t]);
}
ui.querySelectorAll('[data-t]').forEach(b => b.onclick = () => setTool(b.dataset.t));
$('#edsrc').onclick = () => { picking = true; hint('المس مكان المصدر'); };

/* الحفظ والخروج */
async function save() {
  if (dirty) { const np = mk(await toBlob(c, 'image/jpeg', .95)); commit(S.pages.map(p => p === page ? np : p)); }
  ui.hidden = true;
}
function close() {
  if (dirty && !ui.dataset.sure) {
    ui.dataset.sure = 1; hint('فيه تعديلات مش محفوظة، دوس × تاني للخروج');
    return setTimeout(() => delete ui.dataset.sure, 2500);
  }
  delete ui.dataset.sure; ui.hidden = true;
}
const acts = { close, undo, redo, save };
ui.querySelectorAll('[data-e]').forEach(b => b.onclick = () => acts[b.dataset.e]());

/* أزرار فتح المحرر من العارض وتبويب التعديل */
const vb = document.createElement('button');
vb.className = 'ic'; vb.setAttribute('aria-label', 'المحرر'); vb.innerHTML = '<i data-lucide="brush"></i>';
vb.onclick = () => { $('#viewer').hidden = true; open(S.cur); };
$('.vtop').insertBefore(vb, $('#vedit'));
const tb = document.createElement('button');
tb.className = 'pro'; tb.innerHTML = '<i data-lucide="eraser"></i>المحرر: ممحاة وختم وفرشاة ونص';
tb.onclick = () => open(S.cur);
$('.tools').append(tb);
lucide.createIcons();

/* تحميل أداة النصوص */
import('./text.js').then(mod => { T = mod.init({ c, g, layer, hint, markDirty }); });
