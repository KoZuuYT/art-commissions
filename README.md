# Portfólio de comissões — kozzy.

Site estático em `docs/` (GitHub Pages: Settings → Pages → Deploy from a branch → `main` / `docs`).

## Ver no seu PC
    python -m http.server 8765 --directory docs
Depois abra http://localhost:8765 (abrir o index.html direto do disco não funciona).

## Mudar textos, preços, prazos, status "aberto/fechado"
Edite `docs/js/config.js`.

## Adicionar artes novas
1. Salve o `.kra` em `comissoes\<pasta>` ou em `thumbs do max`.
2. `python tools/build_art.py "pasta_dos_projetos"` (precisa de `pip install pillow numpy`).
3. Ajuste título e categorias em `tools/tags.json` e rode `python tools/make_tags.py`.

Categorias: thumbnail, illustration, banner, icon, sheet, fullcolor, celshaded, drawnbg, multi.
Os `.kra` originais nunca são copiados para o site.

## Sobre a proteção das imagens
Não há menu de "salvar imagem", as artes são desenhadas em canvas, os arquivos publicados são embaralhados,
limitados a 1280 px e têm marca d'água. Isso dificulta a cópia, mas **nenhum site consegue impedir**
print de tela ou alguém com conhecimento técnico de capturar o que aparece no navegador.
