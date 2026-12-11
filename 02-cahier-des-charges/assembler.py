#!/usr/bin/env python3
"""
Assembles the cahier des charges into one file, and converts it.

    python3 assembler.py

Produces, next to this script:

  cahier-des-charges.md                            the whole dossier as one markdown file
  ESTD ARCHI 15M – G3 – Cahier des charges.docx

Same chain as the technical specification next door, and deliberately so: two assemblers
that differ would produce two documents that look like they come from two agencies. The
layout work, the page setup, the pagination and the table sizing live in
`03-cahier-specifications-techniques/assembler.py` and are imported from here rather than
copied. A copy drifts on the first correction made to only one of them.

What is specific to this dossier is the ORDER, which the brief imposes and which
`PLAN.md` reproduces, and the annexes, one of which is shared with the other dossier.

One step is left to the word processor on purpose: the table of contents. The brief wants
it with page numbers, and only the software that lays out the pages knows where they
break. Inserting it is one menu entry, and it stays live.
"""

from __future__ import annotations

import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).parent
SECTIONS = HERE / 'sections'
ANNEXES = HERE / 'annexes'
CST = HERE.parent / '03-cahier-specifications-techniques'

# The imposed order, straight from `PLAN.md`. Writing it out rather than globbing the
# folder: a glob sorts alphabetically, which puts C1 before B and D0 before C3 only by
# luck, and reorders the dossier silently the day a file is renamed.
ORDER = [
    SECTIONS / '00-couverture.md',
    SECTIONS / '00-sommaire.md',
    SECTIONS / 'A-descriptifs.md',
    SECTIONS / 'B-plan-de-veille.md',
    SECTIONS / 'C1-etude-de-marche.md',
    SECTIONS / 'C2-benchmark.md',
    SECTIONS / 'C3-analyse-strategie.md',
    SECTIONS / 'D0-mix-marketing.md',
    SECTIONS / 'D1-objectifs-et-editorial.md',
    SECTIONS / 'D3-seo.md',
    SECTIONS / 'D4-smo.md',
    SECTIONS / 'D5-emailing.md',
    SECTIONS / 'D6-analyse-performance.md',
    SECTIONS / 'E-cahier-des-charges-fonctionnel.md',
    SECTIONS / 'E5-mcd-mld.md',
    SECTIONS / 'F-clauses-techniques.md',
    SECTIONS / 'G-identite-visuelle.md',
    SECTIONS / 'H-cahier-de-legalite.md',
    SECTIONS / 'I-matrices-et-gantt.md',
    SECTIONS / 'J-devis.md',
]

ANNEX_ORDER = [
    ('Annexe 1 : calcul du taux journalier moyen', ANNEXES / 'calcul-tjm.md'),
    ('Annexe 2 : questionnaire d\'expression de besoin', ANNEXES / 'questionnaire.md'),
]

OUT_MD = HERE / 'cahier-des-charges.md'
OUT_DOCX = HERE / 'ESTD ARCHI 15M – G3 – Cahier des charges.docx'


# The Mermaid substitution lives in the other assembler, with the rest of what the two
# dossiers share. Imported at module level rather than inside main(), because it is needed
# while the markdown is being built, not at the end.
sys.path.insert(0, str(CST))
from assembler import remplacer_mermaid  # noqa: E402  (import after sys.path is the point)


def clean(text: str, source: pathlib.Path) -> str:
    """Drops what belongs to the repository rather than to the dossier."""
    # Mermaid fences become the images render-mermaid.ts produced from them. Without this
    # pandoc prints them as code, which is what the delivered PDF did on five figures.
    text = remplacer_mermaid(text, source)

    # Image paths are written relative to the section; make them relative to this folder,
    # which is the directory pandoc resolves them from.
    text = text.replace('](../../04-design/', '](../04-design/')

    # Block quotes addressed to the team, not to the jury. Recognised by the phrases the
    # team uses between themselves.
    internal = ('à confirmer avant l', 'Note de production', 'Responsable :',
                'Échéance :', 'à compléter', 'à définir')
    lines, out, skipping = text.splitlines(), [], False
    for line in lines:
        if line.startswith('>') and any(marker in line for marker in internal):
            skipping = True
            continue
        if skipping and (line.startswith('>') or not line.strip()):
            if not line.strip():
                skipping = False
            continue
        skipping = False
        out.append(line)
    return '\n'.join(out)


def build_markdown() -> str:
    parts: list[str] = []
    for path in ORDER:
        if not path.exists():
            sys.exit(f'manquant : {path}')
        parts.append(clean(path.read_text(encoding='utf-8').rstrip(), path))

    parts.append('# Annexes')
    for title, path in ANNEX_ORDER:
        if not path.exists():
            sys.exit(f'manquant : {path}')
        body = clean(path.read_text(encoding='utf-8').rstrip(), path)
        # Each annex arrives with its own level-1 heading; replace it with the numbered
        # one, so the whole dossier keeps a single heading hierarchy and the table of
        # contents nests correctly.
        body = re.sub(r'\A#\s+.*', f'## {title}', body, count=1)
        parts.append(body)

    return '\n\n\\newpage\n\n'.join(parts) + '\n'


def main() -> None:
    markdown = build_markdown()
    OUT_MD.write_text(markdown, encoding='utf-8')

    words = len(markdown.split())
    figures = markdown.count('![')
    tables = markdown.count('\n|---')
    print(f'  {OUT_MD.name}')
    print(f'  {words:,} mots, {figures} figures, {tables} tableaux'.replace(',', ' '))

    cmd = [
        'pandoc', str(OUT_MD),
        '-o', str(OUT_DOCX),
        '--from', 'markdown+pipe_tables+yaml_metadata_block',
        # The SAME reference document as the technical specification. The two dossiers are
        # handed in together and signed by one agency; two page setups would say otherwise
        # before a single line is read.
        '--reference-doc', str(CST / 'design' / 'reference.docx'),
        # Images are referenced from this folder and from `04-design`, which sits beside
        # it. Both roots are given, so a figure moved between them keeps resolving.
        '--resource-path', f'{HERE}:{HERE.parent}',
        '--metadata', 'lang=fr-FR',
    ]
    # No `--toc`, and no `title` metadata, for the reasons written at length in the other
    # assembler: the first duplicates the cover, the second arrives in Google Docs as an
    # empty English heading above the real sommaire.
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stderr, file=sys.stderr)
        sys.exit('pandoc a échoué')

    # The page setup, the 1/100 pagination and the full-width tables, imported rather than
    # reimplemented. `finalise_docx` is the one in the technical specification's
    # assembler, and the day it is corrected both dossiers get the correction.
    from assembler import finalise_docx  # noqa: E402  (import after sys.path is the point)

    finalise_docx(OUT_DOCX)

    size = OUT_DOCX.stat().st_size / 1024
    print(f'  {OUT_DOCX.name}')
    print(f'  {size:,.0f} Ko, A4 portrait, pagination 1/100'.replace(',', ' '))
    if result.stderr.strip():
        print('  avertissements pandoc :')
        for line in result.stderr.strip().splitlines()[:6]:
            print(f'    {line}')


if __name__ == '__main__':
    main()
