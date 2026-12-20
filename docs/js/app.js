(() => {
  const { $, el, t, sfx } = K;
  const byId = Object.fromEntries(CATALOG.map(a => [a.id, a]));
  const PAGE = 24;
  let filters = new Set(), query = '', limit = PAGE;
  // featured pieces first, then the rest
  const all = [...CONFIG.featured.map(i => byId[i]).filter(Boolean), ...CATALOG.filter(a => !CONFIG.featured.includes(a.id))];
  const matching = () => all.filter(a => [...filters].every(f => a.tags.includes(f)) && a.title.toLowerCase().includes(query));

  function thumb(id) { const c = el('canvas'); c.dataset.id = id; c.width = 16; c.height = 9; K.lazy.observe(c); return c; }
  function card(a, i) {
    const b = el('button', 'card'); b.type = 'button';
    const pic = el('span', 'pic'); pic.append(thumb(a.id), el('span', 'shine'));
    const cap = el('span', 'cap'); cap.append(el('b', '', a.title), el('small', '', `${a.layers} ${t('v_layers').toLowerCase()}`));
    b.append(pic, cap);
    b.onclick = () => { Viewer.setOrder(matching()); location.hash = 'art/' + a.id; };
    b.onpointermove = e => {
      const r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      b.style.setProperty('--rx', (-y * 7) + 'deg'); b.style.setProperty('--ry', (x * 9) + 'deg');
      b.style.setProperty('--mx', (x + .5) * 100 + '%'); b.style.setProperty('--my', (y + .5) * 100 + '%');
    };
    b.onpointerleave = () => { b.style.removeProperty('--rx'); b.style.removeProperty('--ry'); };
    b.style.animationDelay = (i % PAGE) * 35 + 'ms';
    return b;
  }
  function gallery(append) {
    const grid = $('#grid'), list = matching();
    if (!append) grid.textContent = '';
    list.slice(grid.childElementCount, limit).forEach((a, i) => grid.append(card(a, i)));
    $('#more').hidden = list.length <= limit; $('#none').hidden = !!list.length;
    $('#count').textContent = `${list.length} / ${all.length}`;
  }
  function chips() {
    const box = $('#chips'); box.textContent = '';
    ['all', 'fullcolor', 'celshaded', 'drawnbg', 'thumbnail', 'illustration', 'banner', 'icon', 'sheet', 'multi'].forEach(f => {
      const n = f === 'all' ? all.length : all.filter(a => a.tags.includes(f)).length;
      const b = el('button', 'chip' + ((f === 'all' ? !filters.size : filters.has(f)) ? ' active' : ''), t('f_' + f)); b.type = 'button'; b.append(el('i', '', n));
      b.onclick = () => {
        if (f === 'all') filters.clear(); else filters.has(f) ? filters.delete(f) : filters.add(f);
        limit = PAGE; sfx.click(); chips(); gallery();
      };
      box.append(b);
    });
  }
  function prices() {
    const box = $('#price-cards'); box.textContent = '';
    CONFIG.prices.forEach(p => {
      const c = el('article', 'price reveal' + (p.id === 'full' ? ' hot' : ''));
      c.append(el('h3', '', t('p_' + p.id)), el('p', 'muted', t(`p_${p.id}_d`)));
      const v = el('div', 'value');
      if (p.usd) v.append(el('b', '', `$${p.usd} USD`), el('span', '', `£${p.gbp} GBP · ${t('avg')}`)); else v.append(el('b', 'quote', t('quote')));
      const ex = el('div', 'examples');
      p.examples.filter(i => byId[i]).forEach(i => {
        const b = el('button'); b.type = 'button'; b.title = byId[i].title; b.append(thumb(i));
        b.onclick = () => { Viewer.setOrder(all.filter(a => a.tags.includes(p.tag))); location.hash = 'art/' + i; };
        ex.append(b);
      });
      const more = el('button', 'btn ghost', t('examples') + ' →'); more.type = 'button';
      more.onclick = () => { filters = new Set([p.tag]); limit = PAGE; sfx.click(); chips(); gallery(); $('#gallery').scrollIntoView({ behavior: 'smooth' }); };
      c.append(v, ex, more); box.append(c);
    });
  }
  function orderForm() {
    const sel = (id, opts) => { const s = $(id), v = s.selectedIndex; s.textContent = ''; opts.forEach(o => s.append(el('option', '', o))); s.selectedIndex = Math.max(0, v); };
    sel('#o-type', CONFIG.prices.map(p => t('p_' + p.id)));
    sel('#o-bg', [t('bg_simple'), t('bg_drawn'), t('bg_none')]);
    $('#o-desc').placeholder = t('o_desc');
  }
  function toast(msg) { const x = $('#toast'); x.textContent = msg; x.classList.remove('show'); void x.offsetWidth; x.classList.add('show'); }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; }
    catch {
      const a = el('textarea'); a.value = text; document.body.append(a); a.select();
      const ok = document.execCommand('copy'); a.remove(); return ok;
    }
  }
  const profile = `https://discord.com/users/${CONFIG.discordId}`;

  const io = new IntersectionObserver(l => l.forEach(x => { if (x.isIntersecting) { x.target.classList.add('in'); io.unobserve(x.target); } }), { threshold: .12 });
  const reveal = () => document.querySelectorAll('.reveal:not(.in)').forEach(e => io.observe(e));

  function language() {
    document.documentElement.lang = K.lang === 'pt' ? 'pt-BR' : 'en';
    document.querySelectorAll('[data-t]').forEach(e => e.textContent = t(e.dataset.t));
    $('#search').placeholder = t('search');
    $('#status').textContent = t(CONFIG.commissionsOpen ? 'open' : 'closed');
    $('#status').classList.toggle('closed', !CONFIG.commissionsOpen);
    $('#lang').textContent = K.lang === 'en' ? 'PT' : 'EN';
    chips(); gallery(); prices(); orderForm(); reveal();
  }

  /* hero: featured pieces slide in one after another */
  function hero() {
    const stage = $('#hero-art'), list = CONFIG.featured.filter(i => byId[i]); let i = 0;
    const show = async () => {
      const id = list[i++ % list.length], c = el('canvas');
      try { await K.paint(c, id, 'full'); } catch { return; }
      c.dataset.id = id; $('.slot', stage).append(c);
      c.animate([{ clipPath: 'polygon(0 0,0 0,-30% 100%,-30% 100%)', transform: 'scale(1.15)' }, { clipPath: 'polygon(0 0,130% 0,100% 100%,-30% 100%)', transform: 'scale(1)' }], { duration: 900, easing: 'cubic-bezier(.7,0,.2,1)' });
      $('#hero-name').textContent = byId[id].title;
      setTimeout(() => [...stage.querySelectorAll('canvas')].slice(0, -1).forEach(o => o.remove()), 950);
    };
    show(); setInterval(() => { if (!document.hidden && !document.documentElement.classList.contains('locked')) show(); }, 5000);
    stage.onclick = () => { const c = [...stage.querySelectorAll('canvas')].pop(); if (c) { Viewer.setOrder(all); location.hash = 'art/' + c.dataset.id; } };
    addEventListener('pointermove', e => { stage.style.setProperty('--tx', (e.clientX / innerWidth - .5) * 8 + 'deg'); stage.style.setProperty('--ty', (.5 - e.clientY / innerHeight) * 6 + 'deg'); });
  }

  function route() {
    const m = location.hash.match(/^#art\/(.+)/);
    if (m) Viewer.open(decodeURIComponent(m[1])); else Viewer.close(true);
  }

  $('#search').oninput = e => { query = e.target.value.trim().toLowerCase(); limit = PAGE; gallery(); };
  $('#more').onclick = () => { limit += PAGE; sfx.click(); gallery(true); };
  $('#lang').onclick = () => { K.lang = K.lang === 'en' ? 'pt' : 'en'; sfx.click(); language(); };
  const snd = $('#sound'), icon = () => snd.textContent = K.muted ? '🔇' : '🔊';
  snd.onclick = () => { K.muted = !K.muted; icon(); sfx.on(); }; icon();
  $('#d-open').href = profile; $('#d-user').textContent = CONFIG.discordUser; $('#d-id').textContent = 'ID ' + CONFIG.discordId;
  $('#d-copy').onclick = async () => { const ok = await copy(CONFIG.discordUser); ok ? sfx.done() : sfx.error(); toast(t(ok ? 'copied' : 'copy_fail')); };
  $('#order-form').onsubmit = async e => {
    e.preventDefault();
    const desc = $('#o-desc').value.trim();
    if (!desc || !$('#o-ack').checked) {
      sfx.error(); toast(t('o_need'));
      $('#order-form').animate([{ translate: '0' }, { translate: '-10px' }, { translate: '10px' }, { translate: '0' }], { duration: 250 });
      return;
    }
    const date = $('#o-date').value, refs = $('#o-refs').value.trim();
    const brief = [`**${t('o_head')}**`, `${t('o_type')}: ${$('#o-type').value}`, `${t('o_chars')}: ${$('#o-chars').value}`, `${t('o_bg')}: ${$('#o-bg').value}`,
      `${t('o_cur')}: ${$('#o-cur').value} (PayPal)`, date && `${t('o_deadline')}: ${date}`, refs && `${t('o_refs')}: ${refs}`, '\n' + desc]
      .filter(Boolean).join('\n');
    const copied = copy(brief);                       // start while the page still has focus
    window.open(profile, '_blank', 'noopener');
    const ok = await copied; ok ? sfx.done() : sfx.error(); toast(t(ok ? 'copied' : 'copy_fail'));
  };
  addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 40), { passive: true });
  addEventListener('click', e => {
    if (e.target.closest('a.btn, nav a')) sfx.click();
    const b = e.target.closest('.btn, .chip'); if (!b) return;
    const r = b.getBoundingClientRect(), s = el('span', 'ripple'); s.style.left = e.clientX - r.left + 'px'; s.style.top = e.clientY - r.top + 'px';
    b.append(s); setTimeout(() => s.remove(), 600);
  });
  $('#s-arts').textContent = CATALOG.length; $('#s-layers').textContent = CATALOG.reduce((n, a) => n + a.layers, 0).toLocaleString('en');
  addEventListener('hashchange', route); addEventListener('popstate', route);
  language(); hero(); route();
})();
