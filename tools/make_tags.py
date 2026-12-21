"""Creates tools/tags.json (title + categories per artwork) and docs/js/catalog.js.
Edit tags.json to rename or re-categorise, then run this again.
New artworks not listed there get default tags automatically."""
import json, os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
arts = json.load(open(os.path.join(ROOT, 'docs', 'art', '_index.json'), encoding='utf-8'))
P = os.path.join(ROOT, 'tools', 'tags.json')

# initial titles, in build order (commissions first, then thumbnails)
TITLES = """Sakamoto — Justice Banner|Sakamoto — Icon|Taro × Takamura — Justice Battlegrounds|Tough Trio|Nagi — Purple Phantom|Cal & Mita|99 Nights in the Forest|Seal & Meat|Expression Sheet — Character Sprites|Bathroom Stalls|SCP-049 Showdown|Aiku & Serpent|Bachira — Monster Within|Isagi — Volley|Ninja Strike|Shadow & Emeralds|Chibi Portrait|Breakthrough — Nagi Banner|The Slap|Nagi — Special Shot|Hourglass Duo|Splatter — Danganronpa|Aiku — Serpent Tackle|Genos Blast|Goalbound — Release|JJS × JSD Crossover|Kaiser — Night Match|RUN! — Horror Game|Kunigami Clash|Ink Game — The Button|Rin & Sae — Split|Sae & Shidou|Yukimiya Sprint|Domain Expansion|Mimicry — Red Mist|NEL Isagi Wings|Aiku — Croc Guard|Aiku — Bicycle Kick|The Announcer|Bachira & The Monster|Bachira Dribble|Bankai!|Barou — Lion King|Barou — Explosion|Charles — Chains|Chidori|Chigiri — Panther|Chigiri — Bullet Speed|Dabi — Blue Flames|Demon King|Don Lorenzo|Drop Kick|Gagamaru — Save|Gagamaru — Goal Line|Gagamaru — Wild Instinct|Gun & Sword|Hanami|Hiori — Frozen Chains|Ichigo — Hollow|Isagi — Egotist Machine|Isagi — Stadium|Isagi — U-20|Kaiser Impact|Kaiser — Lightning|Killua Speed|Kiyora — Ice Slide|Kokichi Muta|Kunigami — Lefty Shot|Kunigami — Wild Card|Kurona — Pink Orbit|Kurona — Neon Strike|Locked 2|Lorenzo — Zombie Dribble|Nanami|Naoya — Projection|Naoya — Aura Farming|NEL Isagi — Blue Lock|Outrunning Thunder|Battle Royale Drop|Rematch|Rin — Again|Rin — Destroyer|Ink Game — The Rope|Sae — Pink Ink|Shidou — Big Bang|Silksong|Skate|GOAL!!! — Playtest|Superman|Ulquiorra|Vergil|Yukimiya — Street|Yuta & Rika|Zantetsu — PXG|Zero Reset Turn|Naoya — Domain|Barou & Nagi|Max Chameleon|Super Saiyan Emeralds|Yukimiya — Project Egoist""".split('|')

def seed():
    assert len(TITLES) == len(arts), (len(TITLES), len(arts))
    S = lambda s: set(map(int, s.split()))
    banner, icon, sheet = S('0 2 3 17 24'), S('1 16'), S('8')
    cel = S('0 1 3 8 11 16 27 38 66 82 86 88 92')
    bg = S('9 13 18 29 32 40 41 50 53 60 64 66 67 71 75 77 78 79 81 82 85 87 91 93 97')
    multi = S('3 5 6 7 9 10 18 20 24 27 28 29 30 31 96')
    tags = {}
    for i, a in enumerate(arts):
        g = ['banner' if i in banner else 'icon' if i in icon else 'sheet' if i in sheet else 'illustration' if i < 22 else 'thumbnail']
        g.append('celshaded' if i in cel else 'fullcolor')
        if i in bg: g.append('drawnbg')
        if i in multi: g.append('multi')
        tags[a['slug']] = {'t': TITLES[i], 'g': g}
    json.dump(tags, open(P, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)

if not os.path.exists(P):
    seed()
tags = json.load(open(P, encoding='utf-8'))
out = []
for a in arts:
    t = tags.get(a['slug'], {'t': a['file'], 'g': ['thumbnail', 'fullcolor']})
    out.append({'id': a['slug'], 'title': t['t'], 'tags': t['g'], 'w': a['w'], 'h': a['h'],
                'layers': a['layers'], 'groups': a['groups']})
with open(os.path.join(ROOT, 'docs', 'js', 'catalog.js'), 'w', encoding='utf-8') as f:
    f.write('window.CATALOG=' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(len(out), 'entries')
