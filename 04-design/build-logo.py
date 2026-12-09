#!/usr/bin/env python3
"""
Turns the two logo files Celia delivered into the declensions the site needs.

    python3 04-design/build-logo.py

Reads `produits/logo-propose-fond-clair.png` and `produits/logo-propose-fond-fonce.png`,
writes into `logo/livre/`.

Three things stand between the files as delivered and a usable mark, and each one is a
measurement rather than an opinion.

1. NO TRANSPARENCY. Both files are fully opaque: the light one sits on pure white, the
   dark one on #1A2E22. The site's header is a warm off-white and its dark surface is
   #0D1610, so either file dropped in as-is shows a visible rectangle around the mark.
   The background is keyed out here, by flooding from the border rather than by replacing
   every pixel of that colour: the artwork contains light areas of its own, and a global
   replace would punch holes through them.

2. PORTRAIT FORMAT, 686 x 947 and 626 x 932. A site header is about seventy pixels tall.
   The full lockup scaled to fit would put the wordmark at four pixels high. The symbol
   and the wordmark are therefore separated, at the empty band the measurement finds
   between them, and recomposed side by side as the horizontal declension the brand did
   not have.

3. RASTER. Nothing here can fix that: a PNG enlarged past its pixels is blurry, and the
   mark cannot be recoloured for a one-colour stamp or an engraving. The exports below are
   sized for the uses the site actually has, at twice the display size so they stay sharp
   on a dense screen. A vector original remains the right thing to ask the designer for.
"""

from __future__ import annotations

import pathlib
from collections import deque

from PIL import Image

HERE = pathlib.Path(__file__).parent
SOURCES = HERE / 'produits'
SORTIE = HERE / 'logo' / 'livre'

# How far a pixel may stray from the border colour and still count as background.
#
# 48, and not more. A soft key with colour unmixing was tried, which is the textbook way
# to remove the halo the dark file shows around its wordmark. It cannot work here: the
# artwork's own dark green sits within a hundred units of the dark green background, so
# any threshold wide enough to catch the anti-aliased rim also floods straight through the
# drawing. The attempt ate the cup and left a mark alone in an empty canvas.
#
# At 48 the symbol comes out clean on both files and the light wordmark comes out clean.
# The dark wordmark keeps a faint rim, and that is why the site uses the symbol with live
# text rather than the raster wordmark on dark surfaces. The real fix is a vector original.
TOLERANCE = 48


def detourer(im: Image.Image) -> Image.Image:
    """Makes the background transparent, flooding inward from the border.

    Flood rather than a global colour replace. The cup is drawn with pale highlights and
    the wordmark has light counters; replacing every pixel near the background colour
    would make holes in both. Only what is CONNECTED to the edge is background.
    """
    im = im.convert('RGBA')
    largeur, hauteur = im.size
    px = im.load()
    reference = px[0, 0][:3]

    def proche(c) -> bool:
        return (abs(c[0] - reference[0]) + abs(c[1] - reference[1])
                + abs(c[2] - reference[2])) <= TOLERANCE

    vus = bytearray(largeur * hauteur)
    file = deque()
    for x in range(largeur):
        for y in (0, hauteur - 1):
            file.append((x, y))
    for y in range(hauteur):
        for x in (0, largeur - 1):
            file.append((x, y))

    while file:
        x, y = file.popleft()
        index = y * largeur + x
        if vus[index]:
            continue
        if not proche(px[x, y]):
            continue
        vus[index] = 1
        px[x, y] = (255, 255, 255, 0)
        if x > 0:
            file.append((x - 1, y))
        if x < largeur - 1:
            file.append((x + 1, y))
        if y > 0:
            file.append((x, y - 1))
        if y < hauteur - 1:
            file.append((x, y + 1))

    return im


def bande_vide(im: Image.Image) -> tuple[int, int]:
    """Finds the widest fully transparent horizontal band, which separates symbol from
    wordmark. Measured rather than guessed: the two files do not split at the same place.
    """
    largeur, hauteur = im.size
    px = im.load()
    densite = [sum(1 for x in range(largeur) if px[x, y][3] > 20) for y in range(hauteur)]
    pleines = [y for y, d in enumerate(densite) if d]
    haut, bas = pleines[0], pleines[-1]

    groupes: list[list[int]] = []
    courant: list[int] = []
    for y in range(haut, bas):
        if densite[y] == 0:
            if courant and y == courant[-1] + 1:
                courant.append(y)
            else:
                if courant:
                    groupes.append(courant)
                courant = [y]
    if courant:
        groupes.append(courant)

    if not groupes:
        raise SystemExit('aucune bande vide entre le symbole et le texte')
    plus_large = max(groupes, key=len)
    return plus_large[0], plus_large[-1]


def composer_horizontal(symbole: Image.Image, mot: Image.Image,
                        hauteur_cible: int = 96) -> Image.Image:
    """Lays the symbol and the wordmark side by side, baselines aligned on the optical
    centre, with a gap of a quarter of the mark's height.

    The gap is proportional and not a fixed number of pixels, so the lockup keeps the same
    proportions at every export size.
    """
    s = symbole.copy()
    s.thumbnail((10_000, hauteur_cible), Image.LANCZOS)

    # The wordmark is set to about 42 % of the symbol's height, which is the ratio the two
    # have in the original file and therefore the one the designer drew.
    cible_mot = max(1, round(hauteur_cible * 0.42))
    m = mot.copy()
    m.thumbnail((10_000, cible_mot), Image.LANCZOS)

    ecart = round(hauteur_cible * 0.22)
    largeur = s.width + ecart + m.width
    toile = Image.new('RGBA', (largeur, hauteur_cible), (255, 255, 255, 0))
    toile.alpha_composite(s, (0, 0))
    toile.alpha_composite(m, (s.width + ecart, (hauteur_cible - m.height) // 2))
    return toile


def exporter(im: Image.Image, nom: str, tailles: list[int], *, par: str = 'largeur') -> None:
    """Exports at the given sizes, measured on the axis that matters for the use.

    The symbol is portrait, about one to two: sized by width it would be twice as tall as
    asked for, and a header that reserves forty pixels of height would get eighty. Each
    declension is therefore exported along the axis its slot constrains.
    """
    SORTIE.mkdir(parents=True, exist_ok=True)
    for taille in tailles:
        copie = im.copy()
        boite = (taille, 10_000) if par == 'largeur' else (10_000, taille)
        copie.thumbnail(boite, Image.LANCZOS)
        chemin = SORTIE / f'{nom}-{taille}.png'
        copie.save(chemin, optimize=True)
        print(f'  {chemin.name:<34} {copie.width} x {copie.height}  '
              f'{chemin.stat().st_size // 1024} Ko')


def traiter(fichier: str, suffixe: str) -> None:
    source = SOURCES / fichier
    if not source.exists():
        raise SystemExit(f'source absente : {source}')

    print(f'{fichier}')
    detoure = detourer(Image.open(source))

    debut, fin = bande_vide(detoure)
    symbole = detoure.crop((0, 0, detoure.width, debut)).crop(
        detoure.crop((0, 0, detoure.width, debut)).getbbox())
    mot = detoure.crop((0, fin + 1, detoure.width, detoure.height))
    mot = mot.crop(mot.getbbox())
    print(f'  separation mesuree a y {debut}..{fin}')

    # The symbol is sized by HEIGHT: it fills a header slot of a given height, and its
    # width follows from the drawing.
    exporter(symbole, f'symbole-{suffixe}', [40, 80, 160], par='hauteur')
    exporter(mot, f'mot-{suffixe}', [320, 640])
    exporter(detoure.crop(detoure.getbbox()), f'vertical-{suffixe}', [240, 480])

    # Composed once at high resolution, then reduced. Composing at the display size and
    # enlarging afterwards gave a 480 export that was still 222 pixels wide.
    exporter(composer_horizontal(symbole, mot, hauteur_cible=320),
             f'horizontal-{suffixe}', [240, 480])


def main() -> None:
    traiter('logo-propose-fond-clair.png', 'clair')
    print()
    traiter('logo-propose-fond-fonce.png', 'fonce')
    print(f'\n  ecrits dans {SORTIE.relative_to(HERE.parent)}')


if __name__ == '__main__':
    main()
