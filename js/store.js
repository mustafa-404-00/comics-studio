import { S, mk, commit, onChange } from './state.js';
import { exportCbz } from './io.js';
const $ = s => document.querySelector(s);
const META = ['series', 'num', 'year', 'writer', 'summary', 'dir', 'fmt', 'maxw', 'q'];

/* قاعدة البيانات */
const db = new Promise((res, rej) => {
  const r = indexedDB.open('comics-studio', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('fonts'); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
const tx = async (store, mode, fn) => {
  const d = await db;
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), r = fn(t.objectStore(store));
    t.oncomplete = () => res(r?.result); t.onerror = () => rej(t.error);
  });
};
const put = (s, k, v) => tx(s, 'readwrite', o => o.put(v, k));
const get = (s, k) => tx(s, 'readonly', o => o.get(k));
const del = (s, k) => tx(s, 'readwrite', o => o.delete(k));

function toast(t) {
  const e = $('#toast'); e.textContent = t; e.classList.add('on');
  clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove('on'), 2600);
}

/* الحفظ التلقائي: كل صفحة بتتحفظ مرة واحدة بس */
const keyOf = new WeakMap(), saved = new Set();
let timer, ready = false;
const schedule = () => { if (!ready) return; clearTimeout(timer); timer = setTimeout(persist, 800); };

async function persist() {
  try {
    const order = S.pages.map(p => {
      if (!keyOf.has(p.blob)) keyOf.set(p.blob, 'p:' + crypto.randomUUID());
      return keyOf.get(p.blob);
    });
    for (const p of S.pages) { const k = keyOf.get(p.blob); if (!saved.has(k)) { await put('kv', k, p.blob); saved.add(k); } }
    await put('kv', 'order', order);
    await put('kv', 'meta', Object.fromEntries(META.map(k => [k, $('#' + k).value])));
    const keep = new Set(order);
    for (const k of await tx('kv', 'readonly', o => o.getAllKeys()))
      if (String(k).startsWith('p:') && !keep.has(k)) { await del('kv', k); saved.delete(k); }
  } catch (e) { console.warn('autosave', e); }
}

async function restore() {
  try {
    const meta = await get('kv', 'meta') || {};
    META.forEach(k => { if (meta[k] != null) $('#' + k).value = meta[k]; });
    $('#qv').textContent = $('#q').value + '%';
    const order = await get('kv', 'order') || [], blobs = [];
    for (const k of order) { const b = await get('kv', k); if (b) { keyOf.set(b, k); saved.add(k); blobs.push(b); } }
    if (blobs.length) { commit(blobs.map(mk)); toast(`رجعت لشغلك: ${blobs.length} صفحة`); }
  } catch (e) { console.warn('restore', e); }
  ready = true;
}

onChange(schedule);
document.addEventListener('input', e => META.includes(e.target.id) && schedule());
document.addEventListener('change', e => META.includes(e.target.id) && schedule());
restore();

/* زرار عدد جديد */
const nb = document.createElement('button');
nb.className = 'chip'; nb.textContent = 'عدد جديد';
nb.onclick = () => {
  if (!nb.dataset.sure) {
    nb.dataset.sure = 1; nb.textContent = 'متأكد؟';
    return setTimeout(() => { delete nb.dataset.sure; nb.textContent = 'عدد جديد'; }, 2500);
  }
  delete nb.dataset.sure; nb.textContent = 'عدد جديد';
  ['series', 'num', 'year', 'writer', 'summary'].forEach(k => $('#' + k).value = '');
  commit([]); toast('ابدأ عدد جديد');
};
$('#pbar').append(nb);

/* حفظ CBR */
const cb = document.createElement('button');
cb.className = 'btn'; cb.innerHTML = '<i data-lucide="archive"></i>حفظ CBR';
cb.onclick = async () => {
  if (!S.pages.length) return toast('مفيش صفحات');
  const prog = p => { $('#progress').classList.toggle('on', p < 1); $('#progress i').style.width = p * 100 + '%'; };
  try {
    const m = { series: $('#series').value, num: $('#num').value, year: $('#year').value,
      writer: $('#writer').value, summary: $('#summary').value, rtl: $('#dir').value === 'rtl' };
    const o = { type: $('#fmt').value, maxw: +$('#maxw').value, q: $('#q').value / 100 };
    const { blob, name } = await exportCbz(S.pages, m, o, prog);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name.replace(/\.cbz$/, '.cbr'); a.click();
    toast(`اتحفظ ${a.download} (${(blob.size / 1048576).toFixed(1)} ميجا)`);
  } catch (e) { toast('التصدير فشل: ' + e.message); } finally { prog(1); }
};
$('#epdf').after(cb);
lucide.createIcons();

/* حفظ الخطوط المستوردة */
document.addEventListener('change', e => {
  if (e.target.id !== 'txi') return;
  const f = e.target.files[0]; if (!f) return;
  const name = f.name.replace(/\.[^.]+$/, '');
  f.arrayBuffer().then(buf => put('fonts', name, { name, buf }));
}, true);

(async () => {
  const fonts = await tx('fonts', 'readonly', o => o.getAll()).catch(() => []);
  if (!fonts?.length) return;
  for (const { name, buf } of fonts) { try { document.fonts.add(await new FontFace(name, buf).load()); } catch {} }
  const wait = setInterval(() => {
    const sel = $('#txf'); if (!sel) return; clearInterval(wait);
    fonts.forEach(({ name }) => { if (![...sel.options].some(o => o.value === name)) sel.append(new Option(name, name)); });
  }, 300);
})();
