/* shared helpers: language, sound, unpacking, copy protection */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  let lang = localStorage.getItem('lang') || 'en';
  const t = k => CONFIG.text[lang][k] ?? CONFIG.text.en[k] ?? k;

  /* ---------- sound (synthesised, no files) ---------- */
  let ac, muted = localStorage.getItem('muted') === '1';
  function tone(freq, dur, { type = 'sine', vol = .05, to, delay = 0 } = {}) {
    if (muted || !ac || ac.state !== 'running') return;
    const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(freq, n);
    if (to) o.frequency.exponentialRampToValueAtTime(to, n + dur);
    g.gain.setValueAtTime(0.0001, n); g.gain.exponentialRampToValueAtTime(vol, n + .008);
    g.gain.exponentialRampToValueAtTime(0.0001, n + dur);
    o.connect(g).connect(ac.destination); o.start(n); o.stop(n + dur + .02);
  }
  const sfx = {
    hover: () => tone(1500, .035, { vol: .012 }),
    click: () => tone(420, .09, { type: 'triangle', to: 720 }),
    on:    () => tone(520, .11, { type: 'triangle', to: 980 }),
    off:   () => tone(620, .11, { type: 'triangle', to: 260 }),
    open:  () => { tone(220, .28, { to: 880, vol: .04 }); tone(660, .2, { delay: .08, vol: .03 }); },
    close: () => tone(700, .2, { to: 180, vol: .04 }),
    done:  () => [660, 880, 1320].forEach((f, i) => tone(f, .18, { delay: i * .07, type: 'triangle' })),
    error: () => tone(180, .2, { type: 'square', vol: .03 }),
    step:  i => tone(330 + (i % 12) * 55, .06, { type: 'triangle', vol: .03 })
  };
  const unlock = () => { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); };
  addEventListener('pointerdown', unlock, true); addEventListener('keydown', unlock, true);
  let lastHover;
  addEventListener('pointerover', e => {
    const h = e.target.closest?.('button, a, .card, label.check');
    if (h && h !== lastHover && e.pointerType === 'mouse') sfx.hover();
    lastHover = h;
  });

  /* ---------- packed files ---------- */
  const crcTable = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc32 = s => { let c = 0xffffffff; for (const b of new TextEncoder().encode(s)) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  async function unpack(id, kind, onProgress) {
    const res = await fetch(`art/${id}.${kind}.bin`);
    if (!res.ok) throw new Error(res.status);
    let data;
    if (onProgress && res.body) {
      const total = +res.headers.get('content-length') || 0, parts = []; let got = 0;
      for (const rd = res.body.getReader();;) {
        const { done, value } = await rd.read(); if (done) break;
        parts.push(value); got += value.length; if (total) onProgress(Math.min(1, got / total));
      }
      data = new Uint8Array(await new Blob(parts).arrayBuffer());
    } else data = new Uint8Array(await res.arrayBuffer());
    let s = crc32(id) || 1; const key = new Uint8Array(1024);
    for (let i = 0; i < 1024; i++) { s = (s ^ (s << 13)) >>> 0; s = (s ^ (s >>> 17)) >>> 0; s = (s ^ (s << 5)) >>> 0; key[i] = s & 255; }
    for (let i = 0; i < data.length; i++) data[i] ^= key[i & 1023];
    return data;
  }
  const decode = bytes => createImageBitmap(new Blob([bytes], { type: 'image/webp' }));

  /* draws a packed picture into a canvas (never an <img>) */
  async function paint(canvas, id, kind) {
    const bmp = await decode(await unpack(id, kind));
    canvas.width = bmp.width; canvas.height = bmp.height;
    canvas.getContext('2d').drawImage(bmp, 0, 0); bmp.close();
    canvas.classList.add('ready');
  }
  const lazy = new IntersectionObserver(list => list.forEach(x => {
    if (!x.isIntersecting) return;
    lazy.unobserve(x.target);
    paint(x.target, x.target.dataset.id, x.target.dataset.kind || 'thumb').catch(() => x.target.classList.add('failed'));
  }), { rootMargin: '300px' });

  /* ---------- copy protection (deterrent only) ---------- */
  const editable = t => t.closest?.('input, textarea, select');
  ['contextmenu', 'dragstart', 'selectstart', 'copy', 'cut'].forEach(ev =>
    document.addEventListener(ev, e => { if (!editable(e.target)) e.preventDefault(); }));
  addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(e.key.toLowerCase())) e.preventDefault(); }, true);

  window.K = { $, el, t, sfx, unpack, decode, paint, lazy,
    get lang() { return lang; }, set lang(v) { lang = v; localStorage.setItem('lang', v); },
    get muted() { return muted; }, set muted(v) { muted = v; localStorage.setItem('muted', v ? '1' : '0'); } };
})();
