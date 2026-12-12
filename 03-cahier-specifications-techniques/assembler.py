#!/usr/bin/env python3
"""
Assembles the technical specification into one file, and converts it.

    python3 assembler.py

Produces, next to this script:

  cahier-specifications-techniques.md    the whole dossier as one markdown file
  ESTD ARCHI 15M – G3 – Cahier des spécifications techniques.docx

The .docx is the deliverable. Google Docs and Word both open it with the headings,
the tables and the seven figures in place, which is what matters: a dossier pasted
as plain text loses its table of contents, and a table of contents typed by hand
stops matching the document on the first edit.

Why a script rather than a copy-paste.

The nine parts are written in nine files, so that four people can work on them at
once. Assembling by hand means remembering the order, the annexes, the shared TJM
file that lives in the OTHER dossier, and the image paths. It means getting it
wrong once, late, on the evening of the deadline.

The brief imposes A4 portrait and pagination in the form 1/100. Pandoc sets
neither, so `finalise_docx` below writes both into the file afterwards.

One step is left to the word processor on purpose: the table of contents. The
brief wants it with page numbers, and only the software that lays out the pages
knows where they break. Inserting it is one menu entry, and it stays live.
"""

from __future__ import annotations

import pathlib
import re
import subprocess
import sys

HERE = pathlib.Path(__file__).parent
SECTIONS = HERE / 'sections'
ANNEXES = HERE / 'annexes'
SHARED_TJM = HERE.parent / '02-cahier-des-charges' / 'annexes' / 'calcul-tjm.md'

ORDER = [
    SECTIONS / '00-couverture.md',
    SECTIONS / '00-sommaire.md',
    SECTIONS / 'A-etat-des-lieux.md',
    SECTIONS / 'B-methodologie.md',
    SECTIONS / 'C-devops-devsecops.md',
    SECTIONS / 'D-workflow-cicd.md',
    SECTIONS / 'E-diagramme-infrastructure.md',
    SECTIONS / 'F-ressources-humaines.md',
    SECTIONS / 'G-procedures-bpmn.md',
    SECTIONS / 'H-gantt.md',
    SECTIONS / 'I-couts-rentabilite.md',
]

ANNEX_ORDER = [
    ('Annexe 1 : calcul du taux journalier moyen', SHARED_TJM),
    ('Annexe 2 : base de calcul des coûts d\'hébergement', ANNEXES / 'annexe-2-hebergement.md'),
    ('Annexe 3 : base de calcul des pertes de la situation actuelle',
     ANNEXES / 'annexe-3-pertes-actuelles.md'),
]

OUT_MD = HERE / 'cahier-specifications-techniques.md'
OUT_DOCX = HERE / 'ESTD ARCHI 15M – G3 – Cahier des spécifications techniques.docx'


# Where render-mermaid.ts writes, and the usable area of an A4 page once the 22 mm side
# margins and the running head are taken off.
MERMAID_PNG = HERE.parent / '04-design' / 'png' / 'mermaid'
LARGEUR_MAX_CM = 16.6
HAUTEUR_MAX_CM = 23.0


def dimensions_png(path: pathlib.Path) -> tuple[int, int]:
    """Reads a PNG's pixel size from its IHDR chunk, which is always the first one."""
    with path.open('rb') as f:
        entete = f.read(24)
    if entete[:8] != b'\x89PNG\r\n\x1a\n':
        sys.exit(f'pas un PNG : {path}')
    return int.from_bytes(entete[16:20], 'big'), int.from_bytes(entete[20:24], 'big')


def remplacer_mermaid(text: str, source: pathlib.Path) -> str:
    """
    Swaps every ```mermaid fence for the image render-mermaid.ts produced from it.

    PANDOC DOES NOTHING WITH A MERMAID FENCE. It has no filter for it, so the block
    travels through to the Word file and then to the PDF as a verbatim code listing. That
    is not a theory: the dossier handed in shows `erDiagram CONTEST ||--o{ PRIZE` printed
    as text on page 85, under the heading "Diagramme entité-association", and four other
    figures were in the same state.

    The fence stays in the section, because that is where a diagram is reviewable and
    correctable. It is replaced HERE, at assembly, so there is still exactly one source.

    THE WIDTH IS COMPUTED, NOT FIXED. Pandoc clamps an over-wide image to the text width
    and leaves the height alone, so a tall flowchart -- and two of these are about twice as
    tall as they are wide -- comes out 34 cm high on a page that offers 23. Deriving the
    width from the image's own ratio makes the tall ones narrow instead of clipped.
    """
    compteur = 0

    def remplacer(_m: 're.Match[str]') -> str:
        nonlocal compteur
        compteur += 1
        image = MERMAID_PNG / f'{source.stem}-{compteur:02d}.png'
        if not image.exists():
            sys.exit(f'figure manquante : {image}\n'
                     f'  lancer : cd 06-app/theetiptop-contest '
                     f'&& npx tsx ../../04-design/render-mermaid.ts')
        largeur_px, hauteur_px = dimensions_png(image)
        largeur_cm = min(LARGEUR_MAX_CM, HAUTEUR_MAX_CM * largeur_px / hauteur_px)
        return f'![](../04-design/png/mermaid/{image.name}){{width={largeur_cm:.1f}cm}}'

    return re.sub(r'^```mermaid[ \t]*\r?\n[\s\S]*?^```[ \t]*$', remplacer, text, flags=re.M)


def clean(text: str, source: pathlib.Path) -> str:
    """Drops what belongs to the repository rather than to the dossier."""
    text = remplacer_mermaid(text, source)

    # Image paths are relative to the section; make them relative to this folder,
    # which is the directory pandoc resolves them from.
    text = text.replace('](../diagrammes/', '](diagrammes/')

    # A block quote addressed to the team, not to the jury. Recognised by the
    # phrases the team uses between themselves.
    lines, out, skipping = text.splitlines(), [], False
    internal = ('à confirmer avant l', 'Note de production', 'Responsable :',
                'Échéance :', 'à compléter')
    for line in lines:
        if line.startswith('>') and any(m in line for m in internal):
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
        # Each annex arrives with its own level-1 heading; replace it with the
        # numbered one, so the whole dossier has a single heading hierarchy.
        body = re.sub(r'\A#\s+.*', f'## {title}', body, count=1)
        parts.append(body)

    return '\n\n\\newpage\n\n'.join(parts) + '\n'


def finalise_docx(path: pathlib.Path) -> None:
    """Adds the pagination the brief asks for, and sizes the tables.

    Two requirements of the plan, both written in bold in the source document:
    « le format du cahier est obligatoirement en portrait au format A4 » and
    « doit comporter une pagination (1/100) et non un numéro de page (1) ».

    Neither comes for free. Pandoc's default template carries no page size at all,
    so the word processor applies whatever its locale says, which is US Letter on
    an American account. And a page number on its own is what every template does
    by default; the brief explicitly refuses it.

    The footer uses two Word fields rather than literal text, so the numbering
    survives every edit: PAGE renumbers itself, NUMPAGES recounts the document.
    """
    import docx
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.oxml.ns import qn
    from docx.shared import Pt, Twips

    def field(run, instruction: str) -> None:
        begin = run._r.makeelement(qn('w:fldChar'), {qn('w:fldCharType'): 'begin'})
        instr = run._r.makeelement(qn('w:instrText'), {qn('xml:space'): 'preserve'})
        instr.text = instruction
        end = run._r.makeelement(qn('w:fldChar'), {qn('w:fldCharType'): 'end'})
        run._r.append(begin)
        run._r.append(instr)
        run._r.append(end)

    # The page itself is set by design/reference.docx, which pandoc copies over.
    # Setting it again here would be a second source for the same value, and the
    # day the two disagree the document silently follows whichever ran last.
    document = docx.Document(str(path))

    # Tables take the full measure, and breathe.
    #
    # Pandoc sizes each table from the relative width of its markdown columns, which
    # leaves most of them stopping two thirds of the way across the page: a table of
    # two short columns looks like a fragment dropped on the sheet rather than part of
    # the layout. Seventy-six of them cannot be dragged into place by hand, and Google
    # Docs refuses to edit more than one table at a time, so it is settled here.
    #
    # The widths are rescaled rather than equalised. A column holding "1.0" and one
    # holding a sentence do not deserve the same share, and pandoc's proportions encode
    # that. They are multiplied by whatever factor makes them fill the text column.
    text_width = Twips(int((210 - 2 * 22) / 25.4 * 1440))    # A4 less the 22 mm margins
    for table in document.tables:
        table.autofit = False
        tbl_pr = table._tbl.tblPr

        for existing in tbl_pr.findall(qn('w:tblW')):
            tbl_pr.remove(existing)
        width = tbl_pr.makeelement(qn('w:tblW'), {
            qn('w:w'): '5000', qn('w:type'): 'pct'})
        tbl_pr.append(width)

        # Air inside the cells. The default is 0 at the top and bottom, which is what
        # makes an imported table look cramped however good the type is.
        for existing in tbl_pr.findall(qn('w:tblCellMar')):
            tbl_pr.remove(existing)
        margins = tbl_pr.makeelement(qn('w:tblCellMar'), {})
        for side, value in (('top', 90), ('bottom', 90), ('left', 110), ('right', 110)):
            margins.append(margins.makeelement(qn(f'w:{side}'), {
                qn('w:w'): str(value), qn('w:type'): 'dxa'}))
        tbl_pr.append(margins)

        grid = table._tbl.find(qn('w:tblGrid'))
        if grid is not None:
            cols = grid.findall(qn('w:gridCol'))
            current = [int(c.get(qn('w:w')) or 0) for c in cols]
            total = sum(current)
            if total:
                factor = text_width.twips / total
                for col, value in zip(cols, current):
                    col.set(qn('w:w'), str(int(value * factor)))

        # The header row repeats at the top of every page the table spills onto.
        if table.rows:
            tr_pr = table.rows[0]._tr.get_or_add_trPr()
            for existing in tr_pr.findall(qn('w:tblHeader')):
                tr_pr.remove(existing)
            tr_pr.append(tr_pr.makeelement(qn('w:tblHeader'), {}))

    for section in document.sections:
        footer = section.footer
        footer.is_linked_to_previous = False
        para = footer.paragraphs[0] if footer.paragraphs else footer.add_paragraph()
        para.text = ''
        para.alignment = WD_ALIGN_PARAGRAPH.CENTER

        run = para.add_run()
        run.font.size = Pt(9)
        field(run, ' PAGE ')
        para.add_run(' / ').font.size = Pt(9)
        run = para.add_run()
        run.font.size = Pt(9)
        field(run, ' NUMPAGES ')

    document.save(str(path))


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
        '--reference-doc', str(HERE / 'design' / 'reference.docx'),
        '--resource-path', str(HERE),
        '--metadata', 'lang=fr-FR',
    ]
    # No `--toc`, and no `title` metadata.
    #
    # Both looked like free wins and both made the document worse. The title
    # metadata prints a title page of its own, which duplicated the cover that is
    # already the first section. And `--toc` inserts a Word field headed "Table of
    # Contents", in English whatever the document language, that Google Docs does
    # not compute on import: it arrived as an empty heading above the real
    # sommaire. The table of contents is inserted in the word processor instead,
    # where it is live, clickable and carries the page numbers the brief asks for.
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode != 0:
        print(result.stderr, file=sys.stderr)
        sys.exit('pandoc a échoué')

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
