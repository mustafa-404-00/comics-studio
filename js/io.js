import { createExtractorFromData } from 'https://cdn.jsdelivr.net/npm/node-unrar-js@2.0.2/+esm';
const WASM = 'https://cdn.jsdelivr.net/npm/node-unrar-js@2.0.2/dist/js/unrar.wasm';
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

const IMG = /\.(jpe?g|png|webp|gif|bmp|avif)$/i;
const byName = (a, b) => a[0].localeCompare(b[0], undefined, { numeric: true });

export async function openFile(f, prog) {
  if (/\.pdf$/i.test(f.name)) return openPdf(f, prog);
  if (f.type.startsWith('image/')) return [f];
  const buf = await f.arrayBuffer(), b = new Uint8Array(buf, 0, 4), items = [];
  if (b[0] === 0x50 && b[1] === 0x4B) {
    const z = await JSZip.loadAsync(buf);
    const list = Object.values(z.files).filter(x => !x.dir && IMG.test(x.name) && !x.name.includes('__MACOSX'));
    for (const [i, x] of list.entries()) { prog(i / list.length); items.push([x.name, await x.async('blob')]); }
  } else {
    const wasmBinary = await (await fetch(WASM)).arrayBuffer();
    const ex = await createExtractorFromData({ wasmBinary, data: buf });
    for (const x of ex.extract().files)
      if (!x.fileHeader.flags.directory && IMG.test(x.fileHeader.name))
        items.push([x.fileHeader.name, new Blob([x.extraction])]);
  }
  return items.sort(byName).map(i => i[1]);
}

async function openPdf(f, prog) {
  const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise, out = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    prog(i / pdf.numPages);
    const p = await pdf.getPage(i), v = p.getViewport({ scale: 2 });
    const c = Object.assign(document.createElement('canvas'), { width: v.width, height: v.height });
    await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise;
    out.push(await new Promise(r => c.toBlob(r, 'image/jpeg', .92)));
  }
  return out;
}

async function encode(pages, { type, maxw, q }, prog) {
  const out = [];
  for (const [i, p] of pages.entries()) {
    prog(i / pages.length);
    const b = await createImageBitmap(p.blob), s = maxw ? Math.min(1, maxw / b.width) : 1;
    const c = document.createElement('canvas');
    c.width = Math.round(b.width * s); c.height = Math.round(b.height * s);
    c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
    out.push(await new Promise(r => c.toBlob(r, type, q)));
  }
  return out;
}

const fname = m => (m.series || 'comic') + (m.num ? ' #' + m.num : '');
const esc = s => s.replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
const tag = (t, v) => v ? `<${t}>${esc(String(v))}</${t}>` : '';

export async function exportCbz(pages, m, o, prog) {
  const z = new JSZip(), ext = o.type === 'image/webp' ? 'webp' : 'jpg';
  (await encode(pages, o, prog)).forEach((b, i) => z.file(String(i + 1).padStart(3, '0') + '.' + ext, b));
  z.file('ComicInfo.xml', '<?xml version="1.0" encoding="utf-8"?>\n<ComicInfo>' +
    tag('Series', m.series) + tag('Number', m.num) + tag('Year', m.year) + tag('Writer', m.writer) +
    tag('Summary', m.summary) + tag('PageCount', pages.length) +
    tag('Manga', m.rtl ? 'YesAndRightToLeft' : 'No') + '</ComicInfo>');
  return { blob: await z.generateAsync({ type: 'blob' }), name: fname(m) + '.cbz' };
}

export async function exportPdf(pages, m, o, prog) {
  let doc;
  for (const b of await encode(pages, { ...o, type: 'image/jpeg' }, prog)) {
    const im = await createImageBitmap(b), w = im.width, h = im.height, or = w > h ? 'l' : 'p';
    im.close();
    if (!doc) doc = new jspdf.jsPDF({ orientation: or, unit: 'px', format: [w, h], hotfixes: ['px_scaling'] });
    else doc.addPage([w, h], or);
    doc.addImage(new Uint8Array(await b.arrayBuffer()), 'JPEG', 0, 0, w, h);
  }
  doc.setProperties({ title: fname(m), author: m.writer || '' });
  return { blob: doc.output('blob'), name: fname(m) + '.pdf' };
}
