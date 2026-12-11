export const toBlob = (c, t = 'image/jpeg', q = .95) => new Promise(r => c.toBlob(r, t, q));
const cv = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const draw = (w, h, fn) => { const c = cv(w, h); fn(c.getContext('2d')); return c; };

export async function load(blob) {
  const b = await createImageBitmap(blob), c = cv(b.width, b.height);
  c.getContext('2d').drawImage(b, 0, 0); b.close(); return c;
}

function levels(c) {
  const g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height), a = d.data;
  const cut = a.length / 4 * .005, lo = [], hi = [];
  for (let ch = 0; ch < 3; ch++) {
    const h = new Uint32Array(256); for (let i = ch; i < a.length; i += 4) h[a[i]]++;
    let s = 0, l = 0; while (s + h[l] < cut) s += h[l++];
    s = 0; let u = 255; while (s + h[u] < cut) s += h[u--];
    lo[ch] = l; hi[ch] = Math.max(u, l + 1);
  }
  for (let i = 0; i < a.length; i++) { const ch = i % 4; if (ch < 3) a[i] = (a[i] - lo[ch]) * 255 / (hi[ch] - lo[ch]); }
  g.putImageData(d, 0, 0); return c;
}

function trim(c) {
  const { width: w, height: h } = c, d = c.getContext('2d').getImageData(0, 0, w, h).data;
  const bg = [d[0], d[1], d[2]];
  const ink = (x, y) => { const i = (y * w + x) * 4;
    return Math.abs(d[i] - bg[0]) + Math.abs(d[i + 1] - bg[1]) + Math.abs(d[i + 2] - bg[2]) > 60; };
  const row = y => { for (let x = 0; x < w; x += 2) if (ink(x, y)) return true; };
  const col = x => { for (let y = 0; y < h; y += 2) if (ink(x, y)) return true; };
  let t = 0, b = h - 1, l = 0, r = w - 1;
  while (t < b && !row(t)) t++; while (b > t && !row(b)) b--;
  while (l < r && !col(l)) l++; while (r > l && !col(r)) r--;
  return draw(r - l + 1, b - t + 1, g => g.drawImage(c, -l, -t));
}

export const ops = {
  rotate: c => [draw(c.height, c.width, g => { g.translate(c.height, 0); g.rotate(Math.PI / 2); g.drawImage(c, 0, 0); })],
  rotateL: c => [draw(c.height, c.width, g => { g.translate(0, c.width); g.rotate(-Math.PI / 2); g.drawImage(c, 0, 0); })],
  flip: c => [draw(c.width, c.height, g => { g.scale(-1, 1); g.drawImage(c, -c.width, 0); })],
  split: (c, o) => {
    const h = c.width >> 1;
    const a = draw(h, c.height, g => g.drawImage(c, 0, 0));
    const b = draw(c.width - h, c.height, g => g.drawImage(c, -h, 0));
    return o.rtl ? [b, a] : [a, b];
  },
  adjust: (c, o) => [draw(c.width, c.height, g => { g.filter = o.filter; g.drawImage(c, 0, 0); })],
  auto: c => [levels(c)],
  trim: c => [trim(c)]
};
