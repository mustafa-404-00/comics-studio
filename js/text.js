const FONTS = [
  ['Lalezar', 'لاليزار'], ['Rakkas', 'رقّاص'], ['Lemonada', 'ليمونادة'], ['Marhey', 'مرحي'],
  ['Aref Ruqaa', 'رقعة'], ['Blaka', 'بلاكا'], ['Changa', 'تشانجا'],
  ['Bangers', 'Bangers'], ['Luckiest Guy', 'Luckiest Guy'], ['Bungee', 'Bungee'], ['Permanent Marker', 'Permanent Marker']
];

const link = document.createElement('link');
link.rel = 'stylesheet';
link.href = 'https://fonts.googleapis.com/css2?family=Lalezar&family=Rakkas&family=Lemonada:wght@700&family=Marhey:wght@700&family=Aref+Ruqaa:wght@700&family=Blaka&family=Changa:wght@800&family=Bangers&family=Luckiest+Guy&family=Bungee&family=Permanent+Marker&display=swap';
document.head.append(link);

const css = document.createElement('style');
css.textContent = `
#edt{position:absolute;inset:0;pointer-events:none}
.tx-sheet{position:absolute;z-index:3;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));display:grid;gap:8px;padding:12px;border-radius:18px}
.tx-sheet textarea,.tx-sheet select{flex:1;width:100%;min-width:0;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px;color:#ececf1;font:inherit;resize:none}
.tx-sheet select option{background:#1b1b21}
.tx-row{display:flex;align-items:center;gap:8px}
.tx-row label{flex:1;display:flex;align-items:center;gap:6px;font-size:.75rem;color:#9a9aa8}
.tx-row input[type=range]{flex:1;min-width:0;accent-color:#f5b301}
.tx-row input[type=color]{flex:none;width:36px;height:36px;border:0;padding:0;border-radius:50%;background:none}
.tx-btn{flex:none;border:1px solid rgba(255,255,255,.15);background:none;color:#ececf1;border-radius:10px;padding:7px 11px;font:inherit;font-size:.8rem;cursor:pointer}
.tx-btn.on{background:rgba(245,179,1,.16);color:#f5b301;border-color:#f5b301}`;
document.head.append(css);

export function init({ c, g, layer, hint, markDirty }) {
  const t = document.createElement('canvas');
  t.id = 'edt'; t.hidden = true; layer.append(t);
  const tg = t.getContext('2d');

  const sheet = document.createElement('div');
  sheet.className = 'tx-sheet glass'; sheet.hidden = true;
  sheet.innerHTML = `
  <textarea id="txv" rows="2" placeholder="اكتب العنوان هنا"></textarea>
  <div class="tx-row">
    <select id="txf">${FONTS.map(([f, n]) => `<option value="${f}">${n}</option>`).join('')}</select>
    <label class="tx-btn">خط +<input type="file" id="txi" accept=".ttf,.otf,.woff,.woff2" hidden></label>
    <input type="color" id="txc" value="#ffd23f" aria-label="لون النص">
  </div>
  <div class="tx-row">
    <label>الحجم<input type="range" id="txs" min="10" max="600" value="120"></label>
    <label>لف<input type="range" id="txr" min="-45" max="45" value="0"></label>
  </div>
  <div class="tx-row">
    <label>إطار<input type="range" id="txw" min="0" max="40" value="8"></label>
    <input type="color" id="txk" value="#1a1a1a" aria-label="لون الإطار">
    <button class="tx-btn on" id="txsh">ظل</button>
    <button class="ed-go" id="txok">ثبّت</button>
  </div>`;
  document.querySelector('#ed').append(sheet);

  const q = s => sheet.querySelector(s);
  const st = { shadow: true, x: 0, y: 0 };
  const read = () => Object.assign(st, {
    text: q('#txv').value, font: q('#txf').value, size: +q('#txs').value, rot: +q('#txr').value,
    color: q('#txc').value, stroke: q('#txk').value, sw: +q('#txw').value
  });
  const font = () => `${st.size}px "${st.font}", "IBM Plex Sans Arabic", sans-serif`;
  const shadow = (k, on) => {
    k.shadowColor = on && st.shadow ? 'rgba(0,0,0,.55)' : 'transparent';
    k.shadowBlur = st.size * .12; k.shadowOffsetY = st.size * .06;
  };

  function paint(k) {
    const L = st.text.split('\n'), lh = st.size * 1.25;
    k.save(); k.translate(st.x, st.y); k.rotate(st.rot * Math.PI / 180);
    k.font = font(); k.textAlign = 'center'; k.textBaseline = 'middle';
    k.direction = /[\u0600-\u06FF]/.test(st.text) ? 'rtl' : 'ltr';
    L.forEach((l, i) => {
      const y = (i - (L.length - 1) / 2) * lh;
      shadow(k, true);
      if (st.sw) { k.lineJoin = 'round'; k.lineWidth = st.sw * 2; k.strokeStyle = st.stroke; k.strokeText(l, 0, y); shadow(k, false); }
      k.fillStyle = st.color; k.fillText(l, 0, y);
    });
    k.restore();
  }

  function draw() {
    tg.clearRect(0, 0, t.width, t.height);
    if (!st.text || !st.text.trim()) return;
    paint(tg);
    const L = st.text.split('\n'); tg.font = font();
    const w = Math.max(...L.map(l => tg.measureText(l).width)) + st.sw * 2 + 24;
    const h = L.length * st.size * 1.25 + st.sw * 2 + 12;
    tg.save(); tg.translate(st.x, st.y); tg.rotate(st.rot * Math.PI / 180);
    tg.setLineDash([14, 10]); tg.lineWidth = Math.max(2, c.width / 400); tg.strokeStyle = '#f5b301';
    tg.strokeRect(-w / 2, -h / 2, w, h); tg.restore();
  }

  sheet.oninput = () => { read(); draw(); };
  document.fonts.addEventListener('loadingdone', draw);
  q('#txf').onchange = async () => { read(); await document.fonts.load(`40px "${st.font}"`, st.text || 'أب'); draw(); };
  q('#txsh').onclick = () => { st.shadow = !st.shadow; q('#txsh').classList.toggle('on', st.shadow); draw(); };

  q('#txi').onchange = async e => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    const name = f.name.replace(/\.[^.]+$/, '');
    try {
      const face = new FontFace(name, await f.arrayBuffer());
      document.fonts.add(await face.load());
      q('#txf').append(new Option(name, name)); q('#txf').value = name;
      read(); draw(); hint('اتضاف الخط: ' + name);
    } catch { hint('الملف ده مش خط صالح'); }
  };

  q('#txok').onclick = async () => {
    read(); if (!st.text.trim()) return hint('اكتب نص الأول');
    await document.fonts.load(`${st.size}px "${st.font}"`, st.text);
    paint(g); q('#txv').value = ''; read(); draw();
    await markDirty(); hint('النص اتثبت ✓');
  };

  let dx = 0, dy = 0;
  return {
    reset() {
      t.width = c.width; t.height = c.height; st.x = c.width / 2; st.y = c.height / 2;
      q('#txs').max = Math.round(c.width / 2); q('#txs').value = Math.round(c.width / 10);
      q('#txw').max = Math.round(c.width / 40);
      read(); draw();
    },
    activate(on) { sheet.hidden = !on; t.hidden = !on; if (on) draw(); },
    down(p) { dx = p.x - st.x; dy = p.y - st.y; },
    move(p) { st.x = p.x - dx; st.y = p.y - dy; draw(); }
  };
}
