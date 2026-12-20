/* layer explorer */
(() => {
  const { $, el, t, sfx } = K;
  const MODES = { normal: 'source-over', multiply: 'multiply', screen: 'screen', overlay: 'overlay', dodge: 'color-dodge', burn: 'color-burn',
    soft_light_svg: 'soft-light', soft_light: 'soft-light', hard_light: 'hard-light', lighten: 'lighten', darken: 'darken', color: 'color',
    saturation: 'saturation', hue: 'hue', luminize: 'luminosity', add: 'lighter', diff: 'difference', erase: 'destination-out' };
  const NAMES = { dodge: 'color dodge', burn: 'color burn', soft_light_svg: 'soft light', luminize: 'luminosity', add: 'addition' };

  let root, view, stage, fade, spot, tree, art, cur = null, token = 0;
  let zoom = 1, px = 0, py = 0, playing = 0, exploded = false, pool = [];
  let order = CATALOG;

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const borrow = () => {
    const c = pool.pop() || mk(art.width, art.height), x = c.getContext('2d');
    x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, c.width, c.height);
    return c;
  };

  /* ---------- compositing ---------- */
  function divide(ctx, src, alpha) {
    const { width: w, height: h } = ctx.canvas;
    const b = ctx.getImageData(0, 0, w, h), s = src.getContext('2d').getImageData(0, 0, w, h);
    for (let i = 0; i < b.data.length; i += 4) {
      const a = s.data[i + 3] / 255 * alpha; if (!a) continue;
      for (let k = i; k < i + 3; k++) { const r = s.data[k] ? Math.min(255, b.data[k] * 255 / s.data[k]) : 255; b.data[k] += (r - b.data[k]) * a; }
    }
    ctx.putImageData(b, 0, 0);
  }
  const shown = n => n.on && !cur.hidden?.has(n);
  function compose(nodes, ctx) {
    for (let i = nodes.length - 1; i >= 0; i--) {           // file order is top layer first
      const n = nodes[i]; if (!shown(n)) continue;
      if (n.k && n.pt && n.o === 1) { compose(n.k, ctx); continue; }
      let src, x = 0, y = 0;
      if (n.k) { src = borrow(); compose(n.k, src.getContext('2d')); }
      else { src = n.bmp; x = n.x; y = n.y; }
      let tmp;
      if (n.c || n.m === 'divide') {
        tmp = borrow(); const c = tmp.getContext('2d'); c.drawImage(src, x, y);
        if (n.c) { c.globalCompositeOperation = 'destination-in'; c.drawImage(ctx.canvas, 0, 0); }
      }
      if (n.m === 'divide') divide(ctx, tmp, n.o);
      else {
        ctx.globalAlpha = n.o; ctx.globalCompositeOperation = MODES[n.m] || 'source-over';
        if (tmp) ctx.drawImage(tmp, 0, 0); else ctx.drawImage(src, x, y);
        ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      }
      if (tmp) pool.push(tmp);
      if (n.k) pool.push(src);
    }
  }
  function render(animate = true) {
    const ctx = art.getContext('2d');
    if (animate) {
      const f = fade.getContext('2d'); f.clearRect(0, 0, fade.width, fade.height); f.drawImage(art, 0, 0);
      fade.getAnimations().forEach(a => a.cancel());
      fade.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, easing: 'ease-out' });
    }
    ctx.clearRect(0, 0, art.width, art.height);
    compose(cur.tree, ctx);
    if (exploded) buildExploded();
  }

  /* ---------- zoom / pan ---------- */
  function apply(smooth) {
    stage.classList.toggle('smooth', !!smooth);
    stage.style.transform = `translate(${px}px,${py}px) scale(${zoom})`;
    $('.v-zoom', root).textContent = Math.round(zoom * 100) + '%';
  }
  function fit(smooth = true) {
    const r = view.getBoundingClientRect();
    zoom = Math.max(.05, Math.min((r.width - 24) / art.width, (r.height - 24) / art.height));
    px = (r.width - art.width * zoom) / 2; py = (r.height - art.height * zoom) / 2; apply(smooth);
  }
  function zoomAt(f, cx, cy, smooth) {
    const r = view.getBoundingClientRect();
    cx ??= r.width / 2; cy ??= r.height / 2;
    const z = Math.max(.1, Math.min(8, zoom * f)), k = z / zoom;
    px = cx - (cx - px) * k; py = cy - (cy - py) * k; zoom = z; apply(smooth);
  }
  const spin = (x, y) => { $('.v-3d-spin', root).style.transform = `rotateX(${x}deg) rotateY(${y}deg)`; };
  function gestures() {
    const pts = new Map(); let last = 0, rx = -12, ry = 24;
    const rel = e => { const r = view.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const onTools = e => e.target.closest('.v-tools');
    view.addEventListener('wheel', e => { e.preventDefault(); if (exploded) return; const p = rel(e); zoomAt(Math.exp(-e.deltaY * .0016), p.x, p.y); }, { passive: false });
    view.addEventListener('pointerdown', e => { if (onTools(e)) return; view.setPointerCapture(e.pointerId); pts.set(e.pointerId, rel(e)); view.classList.add('drag'); last = 0; });
    view.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return;
      const old = pts.get(e.pointerId), p = rel(e); pts.set(e.pointerId, p);
      if (exploded) { ry += (p.x - old.x) * .25; rx = Math.max(-60, Math.min(60, rx - (p.y - old.y) * .25)); spin(rx, ry); return; }
      if (pts.size === 1) { px += p.x - old.x; py += p.y - old.y; apply(); }
      else if (pts.size === 2) {
        const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (last) zoomAt(d / last, (a.x + b.x) / 2, (a.y + b.y) / 2);
        last = d;
      }
    });
    const up = e => { pts.delete(e.pointerId); last = 0; if (!pts.size) view.classList.remove('drag'); };
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
    view.addEventListener('dblclick', e => { if (exploded || onTools(e)) return; const p = rel(e); sfx.click(); zoom > 2.5 ? fit() : zoomAt(2, p.x, p.y, true); });
  }

  /* ---------- 3D exploded view ---------- */
  function buildExploded() {
    const box = $('.v-3d', root), sp = $('.v-3d-spin', root), r = view.getBoundingClientRect();
    const list = []; const flat = ns => ns.forEach(n => { if (!shown(n)) return; n.k && list.length < 40 ? flat(n.k) : list.push(n); });
    flat(cur.tree); list.reverse();
    const w = Math.min(r.width * .6, r.height * .7 * art.width / art.height), h = w * art.height / art.width, s = 640 / art.width;
    const fresh = !sp.childElementCount; sp.textContent = ''; sp.style.width = w + 'px'; sp.style.height = h + 'px';
    const gap = Math.min(70, 520 / Math.max(1, list.length));
    list.forEach((n, i) => {
      const c = mk(640, Math.round(art.height * s)), x = c.getContext('2d');
      if (n.k) { const g = borrow(); compose(n.k, g.getContext('2d')); x.drawImage(g, 0, 0, c.width, c.height); pool.push(g); }
      else x.drawImage(n.bmp, n.x * s, n.y * s, n.w * s, n.h * s);
      sp.append(c);
      const z = `translateZ(${(i - (list.length - 1) / 2) * gap}px)`; c.style.transform = z;
      if (fresh) c.animate([{ transform: 'translateZ(0)', opacity: 0 }, { transform: z, opacity: 1 }], { duration: 600, delay: i * 25, easing: 'cubic-bezier(.2,.9,.2,1.15)', fill: 'backwards' });
    });
    box.hidden = false;
  }
  function setExploded(v) {
    exploded = v; $('[data-a=explode]', root).classList.toggle('active', v);
    stage.style.visibility = v ? 'hidden' : '';
    if (v) { buildExploded(); spin(-12, 24); } else { $('.v-3d', root).hidden = true; $('.v-3d-spin', root).textContent = ''; }
  }

  /* ---------- layer panel ---------- */
  const leaves = (ns, out = []) => { ns.forEach(n => n.k ? leaves(n.k, out) : out.push(n)); return out; };
  const each = (ns, fn) => ns.forEach(n => { fn(n); if (n.k) each(n.k, fn); });
  const sync = () => each(cur.tree, n => n.row?.classList.toggle('off', !n.on));

  function highlight(n) {
    if (!cur?.tree) return;
    const c = spot.getContext('2d');
    spot.classList.toggle('show', !!n && !exploded); stage.classList.toggle('spotting', !!n && !exploded);
    if (!n || exploded) return;                // keep the old picture while it fades out
    c.clearRect(0, 0, spot.width, spot.height);
    leaves([n]).forEach(l => c.drawImage(l.bmp, l.x, l.y));
  }
  function solo(n) {
    const keep = new Set();
    const walk = (ns, trail) => ns.forEach(c => {
      if (c === n) { trail.forEach(x => keep.add(x)); each([c], x => keep.add(x)); }
      else if (c.k) walk(c.k, [...trail, c]);
    });
    walk(cur.tree, []);
    const back = cur.soloed === n;
    each(cur.tree, x => { x.on = back ? !!x.v || !!x.l : keep.has(x) || !!x.l; x.c = x.c0; });
    if (!back) n.c = 0;                        // a clipping layer alone would be invisible
    cur.soloed = back ? null : n; highlight(null); sync(); render(); sfx.on();
  }
  function rows(nodes, host, depth) {
    nodes.forEach(n => {
      const row = el('div', 'row'); row.style.setProperty('--d', depth); n.row = row;
      row.classList.toggle('off', !n.on);
      const eye = el('button', 'eye'); eye.setAttribute('aria-label', n.n);
      if (n.l) { eye.disabled = true; eye.title = t('v_locked'); }
      eye.onclick = () => { stop(); n.on = !n.on; cur.soloed = null; row.classList.toggle('off', !n.on); n.on ? sfx.on() : sfx.off(); highlight(null); render(); };
      const thumb = mk(48, 32), x = thumb.getContext('2d'), s = Math.min(48 / art.width, 32 / art.height);
      const ox = (48 - art.width * s) / 2, oy = (32 - art.height * s) / 2;
      leaves([n]).reverse().forEach(l => x.drawImage(l.bmp, ox + l.x * s, oy + l.y * s, l.w * s, l.h * s));
      const label = el('div', 'label'); label.append(el('b', '', n.n));
      const meta = [n.m !== 'normal' && (NAMES[n.m] || n.m), n.o < 1 && Math.round(n.o * 100) + '%', n.c0 && t('v_clip'), n.l && '🔒'].filter(Boolean);
      if (meta.length) label.append(el('small', '', meta.join(' · ')));
      const sb = el('button', 'solo', t('v_solo')); sb.onclick = () => { stop(); solo(n); };
      row.append(eye, thumb, label, sb);
      row.onpointerenter = e => e.pointerType === 'mouse' && !playing && highlight(n);
      row.onpointerleave = () => highlight(null);
      host.append(row);
      if (n.k) {
        const kids = el('div', 'kids'), inner = el('div'); kids.append(inner);
        const tw = el('button', 'twist', '▾'); tw.onclick = () => { const c = kids.classList.toggle('closed'); tw.classList.toggle('closed', c); sfx.click(); };
        row.classList.add('group'); eye.after(tw); rows(n.k, inner, depth + 1); host.append(kids);
      }
    });
  }

  /* ---------- build-up animation ---------- */
  function stop() {
    if (!playing) return;
    clearTimeout(playing); playing = 0; cur.hidden = null;
    $('[data-a=play]', root).textContent = '▶ ' + t('v_play'); $('.v-progress', root).hidden = true;
    each(cur.tree, n => n.row?.classList.remove('now')); render(false);
  }
  function play() {
    if (playing) return stop();
    const seq = [];
    const walk = ns => [...ns].reverse().forEach(n => { if (!n.on) return; n.k ? walk(n.k) : seq.push(n); });
    walk(cur.tree);
    if (!seq.length) return sfx.error();
    highlight(null); cur.hidden = new Set(seq);
    const bar = $('.v-progress', root); bar.hidden = false; bar.firstElementChild.style.width = '0';
    $('[data-a=play]', root).textContent = '■ ' + t('v_stop');
    let i = 0; const wait = Math.max(160, Math.min(550, 9000 / seq.length));
    const next = () => {
      each(cur.tree, n => n.row?.classList.remove('now'));
      if (i >= seq.length) { stop(); sfx.done(); return; }
      const n = seq[i]; cur.hidden.delete(n); render(); sfx.step(i);
      n.row?.classList.add('now'); n.row?.scrollIntoView({ block: 'nearest' });
      bar.firstElementChild.style.width = (++i / seq.length * 100) + '%';
      playing = setTimeout(next, wait);
    };
    playing = setTimeout(next, 500);
    render();
  }

  /* ---------- open / close ---------- */
  function build() {
    root = el('div', 'viewer'); root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
    root.innerHTML = `
      <header><button data-a="prev" aria-label="Previous">‹</button><div class="v-title"><h3></h3><small></small></div><button data-a="next" aria-label="Next">›</button>
        <span class="grow"></span><button data-a="play"></button><button data-a="explode"></button><button data-a="tab"></button><button data-a="close" class="x" aria-label="Close">✕</button></header>
      <div class="v-body">
        <div class="v-view">
          <div class="v-stage"><canvas class="v-art"></canvas><canvas class="v-fade"></canvas><canvas class="v-spot"></canvas></div>
          <div class="v-3d" hidden><div class="v-3d-spin"></div></div>
          <div class="v-load"><div class="ring"></div><span></span></div>
          <div class="v-progress" hidden><i></i></div>
          <div class="v-hint"></div>
          <div class="v-tools"><button data-a="out" aria-label="Zoom out">−</button><span class="v-zoom"></span><button data-a="in" aria-label="Zoom in">+</button><button data-a="fit"></button></div>
        </div>
        <aside><div class="v-bar"><strong></strong><button data-a="reset"></button><button data-a="all"></button><button data-a="none"></button></div>
          <div class="v-tree"></div><a class="btn primary v-order" href="#order"></a></aside>
      </div>`;
    document.body.append(root);
    view = $('.v-view', root); stage = $('.v-stage', root); art = $('.v-art', root); fade = $('.v-fade', root); spot = $('.v-spot', root); tree = $('.v-tree', root);
    gestures();
    root.addEventListener('click', e => {
      const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
      if (a === 'close') return close();
      if (a === 'prev' || a === 'next') return step(a === 'next' ? 1 : -1);
      sfx.click();
      if (a === 'tab') return void window.open(`${location.pathname}#art/${cur.info.id}`, '_blank', 'noopener');
      if (a === 'fit') return fit();
      if (a === 'in' || a === 'out') return zoomAt(a === 'in' ? 1.4 : 1 / 1.4, null, null, true);
      if (!cur.tree) return;
      if (a === 'play') return play();
      stop();
      if (a === 'explode') return setExploded(!exploded);
      each(cur.tree, n => { n.on = a === 'all' || (a === 'reset' && !!n.v) || !!n.l; n.c = n.c0; });
      cur.soloed = null; sync(); render();
    });
    $('.v-order', root).addEventListener('click', e => { e.preventDefault(); close(true); document.getElementById('order').scrollIntoView(); });
    addEventListener('keydown', e => {
      if (root.hidden) return;
      if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === '+' || e.key === '=') zoomAt(1.3, null, null, true); else if (e.key === '-') zoomAt(1 / 1.3, null, null, true); else if (e.key === '0') fit();
    });
    addEventListener('resize', () => { if (!root.hidden) { fit(false); if (exploded) buildExploded(); } });
  }
  function labels() {
    const set = (s, v) => $(s, root).textContent = v;
    set('[data-a=play]', '▶ ' + t('v_play')); set('[data-a=explode]', '◈ ' + t('v_explode')); set('[data-a=tab]', '↗ ' + t('v_tab'));
    set('[data-a=fit]', t('v_fit')); set('[data-a=reset]', t('v_reset')); set('[data-a=all]', t('v_all')); set('[data-a=none]', t('v_none'));
    set('.v-bar strong', t('v_layers')); set('.v-order', t('v_order')); set('.v-hint', t('v_hint'));
  }
  function step(d) {
    const i = order.findIndex(a => a.id === cur.info.id);
    location.replace('#art/' + order[(i + d + order.length) % order.length].id);
  }
  function free() { if (cur?.tree) leaves(cur.tree).forEach(n => n.bmp.close()); pool = []; }
  async function open(id) {
    if (!root) build();
    const info = CATALOG.find(a => a.id === id); if (!info) return;
    if (cur?.info === info) return;
    if (!order.includes(info)) order = CATALOG;
    if (cur) stop();
    const mine = ++token;
    if (root.hidden) { root.hidden = false; document.documentElement.classList.add('locked'); sfx.open(); } else sfx.click();
    setExploded(false); labels(); free();
    cur = { info, tree: null };
    $('.v-title h3', root).textContent = info.title;
    $('.v-title small', root).textContent = `${info.tags.map(g => t('f_' + g)).join(' · ')} — ${info.layers} ${t('v_layers').toLowerCase()}`;
    art.width = fade.width = spot.width = info.w; art.height = fade.height = spot.height = info.h;
    stage.style.width = info.w + 'px'; stage.style.height = info.h + 'px'; stage.classList.remove('spotting'); spot.classList.remove('show');
    tree.textContent = ''; fit(false);
    const load = $('.v-load', root), msg = $('span', load); load.hidden = false; msg.textContent = t('v_loading');
    stage.animate([{ opacity: 0, filter: 'blur(12px)' }, { opacity: 1, filter: 'blur(0)' }], { duration: 450, easing: 'ease-out' });
    K.unpack(id, 'full').then(K.decode).then(b => { if (mine === token && !cur.tree) art.getContext('2d').drawImage(b, 0, 0, art.width, art.height); b.close(); }).catch(() => {});
    try {
      const [nodes, data] = await Promise.all([
        fetch(`art/${id}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }),
        K.unpack(id, 'layers', p => { if (mine === token) msg.textContent = `${t('v_loading')} ${Math.round(p * 100)}%`; })
      ]);
      const list = []; each(nodes, n => { if (!n.v) delete n.l; n.on = !!n.v; n.c0 = n.c; if (!n.k) list.push(n); });   // only a visible signature is locked
      await Promise.all(list.map(async n => n.bmp = await K.decode(data.subarray(n.at, n.at + n.len))));
      if (mine !== token) return list.forEach(n => n.bmp.close());
      cur.tree = nodes; rows(nodes, tree, 0); render(); load.hidden = true; sfx.done();
      [...tree.querySelectorAll('.row')].slice(0, 30).forEach((r, i) =>
        r.animate([{ opacity: 0, transform: 'translateX(24px)' }, { opacity: 1, transform: 'none' }], { duration: 300, delay: i * 22, fill: 'backwards', easing: 'ease-out' }));
    } catch (e) { console.error(e); if (mine === token) { msg.textContent = '⚠ ' + e.message; sfx.error(); } }
  }
  function close(silent) {
    if (!root || root.hidden) return;
    stop(); token++; setExploded(false); free(); cur = null; root.hidden = true; document.documentElement.classList.remove('locked');
    if (!silent) sfx.close();
    if (location.hash.startsWith('#art/')) history.pushState(null, '', location.pathname + location.search);
  }
  window.Viewer = { open, close, setOrder: l => order = l };
})();
