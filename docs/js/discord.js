/* Live Discord profile card.
   Avatar, name, banner and badges: public lookup service (unofficial; if it is down the card keeps its default look).
   Online status, custom status and bio: Lanyard, only works after joining discord.gg/lanyard.
   With Lanyard, the bot command ".set bio your text" sets the description shown on the card. */
(() => {
  const { $, el } = K;
  const id = CONFIG.discordId;
  const PROFILE = `https://avatar-cyan.vercel.app/api/${id}`;
  const PRESENCE = `https://api.lanyard.rest/v1/users/${id}`;
  const STATUS = { online: '#23a55a', idle: '#f0b232', dnd: '#f23f43', offline: '#80848e' };
  // only images from these hosts are ever shown
  const safe = u => typeof u === 'string' && /^https:\/\/(cdn\.discordapp\.com|raw\.githubusercontent\.com)\/[\w\-./%?=&]+$/.test(u) ? u : null;
  const hex = c => /^#[0-9a-f]{6}$/i.test(c) ? c : null;

  const card = $('#contact'), avatar = $('.avatar', card), banner = $('.banner', card);
  const image = (src, cls) => { const i = el('img', cls); i.alt = ''; i.draggable = false; i.src = src; return i; };

  function profile(p) {
    if (!p || p.id !== id) return;
    if (p.display_name) $('#d-user').textContent = p.display_name;
    if (p.username) { CONFIG.discordUser = p.username; $('#d-id').textContent = '@' + p.username; }
    const face = safe(p.avatarUrl);
    if (face) {
      const img = image(face.replace('size=512', 'size=256'), 'face');
      img.onload = () => { avatar.querySelectorAll('.face, .deco').forEach(x => x.remove()); avatar.classList.add('has-face'); avatar.append(img);
        const deco = safe(p.avatar_decoration?.url || p.avatar_decoration); if (deco) avatar.append(image(deco, 'deco')); };
    }
    const art = safe(p.bannerUrl), colour = hex(p.banner_color);
    if (art) banner.style.background = `url("${art}") center / cover`;
    else if (colour) banner.style.background = colour;
    const badges = $('#d-badges'); badges.textContent = '';
    (p.badges || []).forEach(b => { const src = safe(b.iconUrl); if (!src) return; const i = image(src); i.title = String(b.name); i.onerror = () => i.replaceWith(el('span', 'badge', i.title)); badges.append(i); });
  }

  function presence(d) {
    const dot = $('#d-status'), custom = $('#d-custom'), bio = $('#d-bio');
    if (!d) { dot.hidden = custom.hidden = bio.hidden = true; return; }
    dot.hidden = false; dot.style.background = STATUS[d.discord_status] || STATUS.offline; dot.title = d.discord_status;
    const c = (d.activities || []).find(a => a.type === 4);
    custom.textContent = c ? [c.emoji && !c.emoji.id ? c.emoji.name : '', c.state].filter(Boolean).join(' ') : '';
    custom.hidden = !custom.textContent;
    bio.textContent = d.kv?.bio || ''; bio.hidden = !bio.textContent;
  }

  const get = url => fetch(url, { cache: 'no-cache', referrerPolicy: 'no-referrer' }).then(r => r.ok ? r.json() : null).catch(() => null);
  const loadProfile = () => get(PROFILE).then(profile);
  const loadPresence = () => get(PRESENCE).then(j => presence(j?.success ? j.data : null));

  // fetch only when the card gets close to the screen, then keep it fresh
  new IntersectionObserver((list, watcher) => {
    if (!list.some(x => x.isIntersecting)) return;
    watcher.disconnect(); loadProfile(); loadPresence();
    setInterval(() => { if (!document.hidden) loadPresence(); }, 30000);
  }, { rootMargin: '600px' }).observe(card);
})();
