import { createExtractorFromData } from 'https://cdn.jsdelivr.net/npm/node-unrar-js@2.0.2/+esm';
const WASM = 'https://cdn.jsdelivr.net/npm/node-unrar-js@2.0.2/dist/js/unrar.wasm';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

const $ = s => document.querySelector(s);
const IMG = /\.(jpe?g|png|webp|gif|bmp)$/i;
const say = t => $('#status').textContent = t;
const toBlob = (c, t, q) => new Promise(r => c.toBlob(r, t, q));
const page = (blob, sel = false) => ({ blob, url: URL.createObjectURL(blob), sel });
let pages = [];

$('#file').onchange = async e => {
  const files = [...e.target.files]; if (!files.length) return;
  try {
    for (const f of files) {
      say('بيفتح ' + f.name + '...');
      if (/\.pdf$/i.test(f.name)) await openPdf(f);
      else if (/\.(cbr|cbz|zip|rar)$/i.test(f.name)) await openArchive(f);
      else pages.push(page(f));
    }
    if (!$('#series').value) $('#series').value = files[0].name.replace(/\.[^.]+$/, '');
    render(); say(pages.length + ' صفحة. اضغط على الصفحات عشان تختارها');
  } catch (err) { say('الملف ما اتفتحش: ' + err.message); }
  e.target.value = '';
};

async function openArchive(f) {
  const buf = await f.arrayBuffer(), b = new Uint8Array(buf), items = [];
  if (b[0] === 0x50 && b[1] === 0x4B) {
    const z = await JSZip.loadAsync(buf);
    for (const x of Object.values(z.files))
      if (!x.dir && IMG.test(x.name)) items.push([x.name, await x.async('blob')]);
  } else {
    const wasmBinary = await (await fetch(WASM)).arrayBuffer();
    const ex = await createExtractorFromData({ wasmBinary, data: buf });
    for (const x of ex.extract().files)
      if (!x.fileHeader.flags.directory && IMG.test(x.fileHeader.name))
        items.push([x.fileHeader.name, new Blob([x.extraction])]);
  }
  items.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
       .forEach(i => pages.push(page(i[1])));
}

async function openPdf(f) {
  const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise;
  for (let i = 1; i <= pdf.numPages; i++) {
    say(`صفحة ${i} من ${pdf.numPages}`);
    const p = await pdf.getPage(i), v = p.getViewport({ scale: 2 });
    const c = Object.assign(document.createElement('canvas'), { width: v.width, height: v.height });
    await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    pages.push(page(await toBlob(c, 'image/jpeg', .92)));
  }
}

function render() {
  $('#tools').hidden = !pages.length;
  $('#grid').innerHTML = '';
  pages.forEach((p, i) => {
    const d = document.createElement('div');
    d.className = 'pg' + (p.sel ? ' sel' : '');
    d.innerHTML = `<img src="${p.url}" loading="lazy" alt="صفحة ${i + 1}"><span>${i + 1}</span>`;
    d.onclick = () => { p.sel = !p.sel; d.classList.toggle('sel'); };
    $('#grid').append(d);
  });
}

async function canvasOf(blob) {
  const im = await createImageBitmap(blob), c = document.createElement('canvas');
  c.width = im.width; c.height = im.height; c.getContext('2d').drawImage(im, 0, 0); return c;
}
function slice(src, x, w) {
  const c = document.createElement('canvas'); c.width = w; c.height = src.height;
  c.getContext('2d').drawImage(src, -x, 0); return c;
}
function levels(c) {
  const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), a = d.data, cut = a.length / 4 * .005, lo = [], hi = [];
  for (let ch = 0; ch < 3; ch++) {
    const h = new Uint32Array(256); for (let i = ch; i < a.length; i += 4) h[a[i]]++;
    let s = 0, l = 0; while (s + h[l] < cut) s += h[l++];
    s = 0; let u = 255; while (s + h[u] < cut) s += h[u--];
    lo[ch] = l; hi[ch] = Math.max(u, l + 1);
  }
  for (let i = 0; i < a.length; i++) { const ch = i % 4; if (ch < 3) a[i] = (a[i] - lo[ch]) * 255 / (hi[ch] - lo[ch]); }
  g.putImageData(d, 0, 0);
}

const ops = {
  rotate: c => { const r = document.createElement('canvas'); r.width = c.height; r.height = c.width;
    const g = r.getContext('2d'); g.translate(r.width, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); return [r]; },
  split: c => { const h = Math.floor(c.width / 2), a = slice(c, 0, h), b = slice(c, h, c.width - h);
    return $('#dir').value === 'rtl' ? [b, a] : [a, b]; },
  color: c => { levels(c); return [c]; }
};

async function apply(op) {
  if (!pages.some(p => p.sel)) return say('اختار صفحة أو أكتر الأول');
  const out = []; let k = 0;
  for (const p of pages) {
    if (!p.sel) { out.push(p); continue; }
    say('بيعدّل صفحة ' + (++k) + '...');
    for (const c of ops[op](await canvasOf(p.blob))) out.push(page(await toBlob(c, 'image/jpeg', .95), true));
    URL.revokeObjectURL(p.url);
  }
  pages = out; render(); say('اتعدّل ✅');
}

function move(d) {
  const idx = pages.map((p, i) => p.sel ? i : -1).filter(i => i >= 0);
  if (d > 0) idx.reverse();
  for (const i of idx) { const j = i + d;
    if (j >= 0 && j < pages.length && !pages[j].sel) [pages[i], pages[j]] = [pages[j], pages[i]]; }
  render();
}

document.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
  const a = b.dataset.a;
  if (a === 'up') move(-1);
  else if (a === 'down') move(1);
  else if (a === 'del') { pages = pages.filter(p => !p.sel || URL.revokeObjectURL(p.url)); render(); }
  else if (a === 'all') { const v = !pages.every(p => p.sel); pages.forEach(p => p.sel = v); render(); }
  else apply(a);
});

async function finalPages(type) {
  const W = +$('#maxw').value || 1e5, q = +$('#q').value / 100, out = [];
  for (let i = 0; i < pages.length; i++) {
    say(`بيجهّز ${i + 1} من ${pages.length}`);
    const im = await createImageBitmap(pages[i].blob), s = Math.min(1, W / im.width), c = document.createElement('canvas');
    c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    out.push(await toBlob(c, type, q));
  }
  return out;
}

const esc = s => s.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
const tag = (t, v) => v ? `<${t}>${esc(v)}</${t}>` : '';
const title = () => { const s = $('#series').value || 'comic', n = $('#num').value; return n ? `${s} #${n}` : s; };
function comicInfo() {
  return '<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo>' + tag('Series', $('#series').value) +
    tag('Number', $('#num').value) + tag('Year', $('#year').value) + tag('PageCount', String(pages.length)) +
    tag('Manga', $('#dir').value === 'rtl' ? 'YesAndRightToLeft' : 'No') + '</ComicInfo>';
}
function save(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name });
  a.click(); say(`اتحفظ ✅ ${name} (${(blob.size / 1048576).toFixed(1)} ميجا)`);
}

$('#cbz').onclick = async () => {
  const fmt = $('#fmt').value, ext = fmt === 'image/webp' ? 'webp' : 'jpg', z = new JSZip();
  (await finalPages(fmt)).forEach((b, i) => z.file(String(i + 1).padStart(3, '0') + '.' + ext, b));
  z.file('ComicInfo.xml', comicInfo());
  save(await z.generateAsync({ type: 'blob' }), title() + '.cbz');
};

$('#pdf').onclick = async () => {
  let doc;
  for (const b of await finalPages('image/jpeg')) {
    const im = await createImageBitmap(b), w = im.width, h = im.height, o = w > h ? 'l' : 'p';
    if (!doc) doc = new jspdf.jsPDF({ orientation: o, unit: 'px', format: [w, h], hotfixes: ['px_scaling'] });
    else doc.addPage([w, h], o);
    doc.addImage(new Uint8Array(await b.arrayBuffer()), 'JPEG', 0, 0, w, h);
  }
  save(doc.output('blob'), title() + '.pdf');
};

$('#clear').onclick = () => { pages.forEach(p => URL.revokeObjectURL(p.url)); pages = []; render(); say('افتح عدد جديد'); };
