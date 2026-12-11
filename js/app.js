import { S, mk, commit, undo, redo, canUndo, canRedo, onChange } from './state.js';
import { openFile, exportCbz, exportPdf } from './io.js';
import { ops, load, toBlob } from './image.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
lucide.createIcons();

function toast(t) { const e = $('#toast'); e.textContent = t; e.classList.add('on');
  clearTimeout(e.t); e.t = setTimeout(() => e.classList.remove('on'), 2600); }
function progress(p) { $('#progress').classList.toggle('on', p != null && p < 1);
  $('#progress i').style.width = (p || 0) * 100 + '%'; }

/* التبويبات */
function tab(n) {
  $$('.tab').forEach(t => t.classList.toggle('on', t.id === 't-' + n));
  $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === n));
  if (n === 'edit') showEdit();
}
$$('.tabs button').forEach(b => b.onclick = () => tab(b.dataset.tab));

/* الشبكة */
function render() {
  const n = S.pages.length;
  $('#empty').hidden = n > 0; $('#pbar').hidden = !n;
  $('#grid').replaceChildren(...S.pages.map((p, i) => {
    const d = document.createElement('button');
    d.className = 'pg' + (S.sel.has(p.id) ? ' sel' : ''); d.dataset.id = p.id;
    d.innerHTML = `<img src="${p.url}" loading="lazy" alt="صفحة ${i + 1}"><b>${i + 1}</b>`;
    return d;
  }));
  $('#count').textContent = S.selecting ? `${S.sel.size} محدد` : `${n} صفحة`;
  $('#undo').disabled = !canUndo(); $('#redo').disabled = !canRedo();
  document.body.classList.toggle('selecting', S.selecting);
}
onChange(() => {
  const ids = new Set(S.pages.map(p => p.id));
  S.sel.forEach(id => ids.has(id) || S.sel.delete(id));
  S.cur = Math.min(S.cur, Math.max(0, S.pages.length - 1));
  render(); if ($('#t-edit').classList.contains('on')) showEdit();
});

const sortable = Sortable.create($('#grid'), {
  animation: 150, delay: 180, delayOnTouchOnly: true, disabled: true, ghostClass: 'ghost',
  onEnd: e => { if (e.oldIndex === e.newIndex) return;
    const a = [...S.pages]; a.splice(e.newIndex, 0, a.splice(e.oldIndex, 1)[0]); commit(a); }
});
function setSelecting(v) { S.selecting = v; if (!v) S.sel.clear(); sortable.option('disabled', !v); render(); }
$('#selmode').onclick = () => setSelecting(!S.selecting);

$('#grid').onclick = e => {
  const b = e.target.closest('.pg'); if (!b) return;
  const id = +b.dataset.id;
  if (!S.selecting) return openViewer(S.pages.findIndex(p => p.id === id));
  S.sel.has(id) ? S.sel.delete(id) : S.sel.add(id);
  b.classList.toggle('sel'); $('#count').textContent = `${S.sel.size} محدد`;
};
$('#grid').oncontextmenu = e => {
  const b = e.target.closest('.pg'); if (!b || S.selecting) return;
  e.preventDefault(); S.sel.add(+b.dataset.id); setSelecting(true);
};

$$('[data-act]').forEach(b => b.onclick = () => {
  const a = b.dataset.act, sel = S.pages.filter(p => S.sel.has(p.id));
  if (a === 'all') { S.sel = new Set(S.sel.size === S.pages.length ? [] : S.pages.map(p => p.id)); return render(); }
  if (!sel.length) return toast('اختار صفحة الأول');
  if (a === 'del') return commit(S.pages.filter(p => !S.sel.has(p.id)));
  if (a === 'dup') return commit(S.pages.flatMap(p => S.sel.has(p.id) ? [p, mk(p.blob)] : [p]));
  if (a === 'edit') { S.scope = 'sel'; S.cur = S.pages.indexOf(sel[0]); return tab('edit'); }
  run(a, sel);
});

/* تنفيذ العمليات */
async function run(op, targets, opt = {}) {
  if (!targets.length) return toast('مفيش صفحات');
  const set = new Set(targets.map(p => p.id)), out = []; let k = 0;
  opt.rtl = $('#dir').value === 'rtl';
  try {
    for (const p of S.pages) {
      if (!set.has(p.id)) { out.push(p); continue; }
      progress(++k / targets.length);
      for (const c of ops[op](await load(p.blob), opt)) {
        const np = mk(await toBlob(c)); out.push(np);
        if (S.sel.has(p.id)) S.sel.add(np.id);
      }
    }
    commit(out); toast('تم ✓');
  } catch (e) { toast('حصل خطأ: ' + e.message); } finally { progress(null); }
}

/* التعديل */
const targets = () => S.scope === 'all' ? S.pages
  : S.scope === 'sel' ? S.pages.filter(p => S.sel.has(p.id)) : [S.pages[S.cur]].filter(Boolean);
const filterStr = () => `brightness(${$('#br').value}%) contrast(${$('#ct').value}%) saturate(${$('#st').value}%)`;
function showEdit() {
  const p = S.pages[S.cur];
  $('#eimg').src = p ? p.url : '';
  $('#epos').textContent = p ? `صفحة ${S.cur + 1} من ${S.pages.length}` : 'افتح ملف الأول';
  $$('#scope button').forEach(b => b.classList.toggle('on', b.dataset.s === S.scope));
}
$('#eprev').onclick = () => { if (S.cur > 0) { S.cur--; showEdit(); } };
$('#enext').onclick = () => { if (S.cur < S.pages.length - 1) { S.cur++; showEdit(); } };
$$('#scope button').forEach(b => b.onclick = () => { S.scope = b.dataset.s; showEdit(); });
$$('[data-tool]').forEach(b => b.onclick = () => run(b.dataset.tool, targets()));
$$('#t-edit input[type=range]').forEach(r => r.oninput = () => $('#eimg').style.filter = filterStr());
function resetAdj() { ['br', 'ct', 'st'].forEach(i => $('#' + i).value = 100); $('#eimg').style.filter = ''; }
$('#reset').onclick = resetAdj;
$('#applyAdj').onclick = async () => { await run('adjust', targets(), { filter: filterStr() }); resetAdj(); };

/* العارض */
const vpos = () => $('#vpos').textContent = `${S.cur + 1} / ${S.pages.length}`;
function openViewer(i) {
  const t = $('#track'); t.dir = $('#dir').value;
  t.replaceChildren(...S.pages.map(p => { const f = document.createElement('figure');
    f.innerHTML = `<img src="${p.url}" loading="lazy" alt="">`; return f; }));
  $('#viewer').hidden = false; S.cur = i; vpos();
  requestAnimationFrame(() => t.children[i].scrollIntoView({ inline: 'start' }));
}
$('#track').onscroll = () => { const t = $('#track'); S.cur = Math.round(Math.abs(t.scrollLeft) / t.clientWidth); vpos(); };
$('#vclose').onclick = () => $('#viewer').hidden = true;
$('#vedit').onclick = () => { $('#viewer').hidden = true; S.scope = 'one'; tab('edit'); };

/* رجوع وتقدم */
$('#undo').onclick = undo; $('#redo').onclick = redo;
addEventListener('keydown', e => { if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
  e.preventDefault(); e.shiftKey ? redo() : undo(); });

/* فتح الملفات */
$('#file').onchange = async e => {
  const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
  try {
    const blobs = [];
    for (const f of fs) { toast('بيفتح ' + f.name); blobs.push(...await openFile(f, progress)); }
    if (!blobs.length) return toast('مفيش صور في الملف ده');
    commit([...S.pages, ...blobs.map(mk)]);
    if (!$('#series').value) $('#series').value = fs[0].name.replace(/\.[^.]+$/, '');
    toast(`اتفتح ${blobs.length} صفحة`);
  } catch (err) { toast('الملف ما اتفتحش: ' + err.message); } finally { progress(null); }
};

/* التصدير */
$('#q').oninput = () => $('#qv').textContent = $('#q').value + '%';
const meta = () => ({ series: $('#series').value, num: $('#num').value, year: $('#year').value,
  writer: $('#writer').value, summary: $('#summary').value, rtl: $('#dir').value === 'rtl' });
const opts = () => ({ type: $('#fmt').value, maxw: +$('#maxw').value, q: $('#q').value / 100 });
async function doExport(fn) {
  if (!S.pages.length) return toast('مفيش صفحات');
  try {
    const { blob, name } = await fn(S.pages, meta(), opts(), progress);
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click();
    toast(`اتحفظ ${name} (${(blob.size / 1048576).toFixed(1)} ميجا)`);
  } catch (e) { toast('التصدير فشل: ' + e.message); } finally { progress(null); }
}
$('#ecbz').onclick = () => doExport(exportCbz);
$('#epdf').onclick = () => doExport(exportPdf);
render();
