#!/usr/bin/env python3
"""
Turns an assembled dossier into the PDF the brief asks for.

    python3 design/build-pdf.py <fichier.md> <sortie.pdf>

Called by both assemblers. The brief imposes A4 portrait and pagination in the form
`1/100` rather than a bare page number, and it asks for PDF in the final archive.

Why Chromium and not LibreOffice.

The obvious route is `soffice --convert-to pdf` on the .docx that pandoc already produces.
It needs a 400 Mo office suite on every machine that rebuilds the dossier, and its
rendering of a pandoc .docx differs from Word's, so the PDF would not match the file the
jury opens. Chromium is already installed here, for the functional suite and for the
figures of the technical specification, and its print pipeline takes a page size, margins
and a footer template with the current page and the total, which is exactly the `1/100`
the brief demands.

The typography is NOT re-invented: the family, the sizes, the colours and the margins are
the ones `build-reference.py` writes into the Word reference document. The two outputs are
handed in together and have to look like one agency.
"""

from __future__ import annotations

import pathlib
import subprocess
import sys
import tempfile

HERE = pathlib.Path(__file__).parent

# The same values as `build-reference.py`, which styles the .docx. Changing one without
# the other is how two deliverables of one dossier start looking like two dossiers.
INK = '#1B2733'
HEADING = '#2F5D8C'
MUTED = '#5A6B7D'
RULE = '#8FA3B8'

MARGE_LATERALE_MM = 22
MARGE_HAUT_MM = 20
MARGE_BAS_MM = 18

FEUILLE = f"""
@page {{ size: A4 portrait; }}

html {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}

body {{
  font-family: Inter, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  font-size: 10.5pt;
  line-height: 1.5;
  color: {INK};
  margin: 0;
}}

/* The heading scale of the Word reference: 21, 15.5, 12.5, 11 points. */
h1 {{ font-size: 21pt; color: {HEADING}; border-bottom: 1pt solid {RULE};
     padding-bottom: 4pt; margin: 0 0 14pt; page-break-before: always;
     page-break-after: avoid; }}
h1:first-of-type {{ page-break-before: avoid; }}
h2 {{ font-size: 15.5pt; color: {HEADING}; margin: 20pt 0 8pt; page-break-after: avoid; }}
h3 {{ font-size: 12.5pt; color: {HEADING}; margin: 16pt 0 6pt; page-break-after: avoid; }}
h4 {{ font-size: 11pt; margin: 13pt 0 5pt; page-break-after: avoid; }}

p {{ margin: 0 0 8pt; }}
strong {{ font-weight: 600; }}

ul, ol {{ margin: 0 0 9pt; padding-left: 16pt; }}
li {{ margin-bottom: 3pt; }}

/* Tables take the full measure, like `finalise_docx` makes them do in the .docx. */
table {{
  width: 100%;
  border-collapse: collapse;
  margin: 10pt 0 14pt;
  font-size: 9.5pt;
  page-break-inside: auto;
}}
thead {{ display: table-header-group; }}
tr {{ page-break-inside: avoid; }}
th, td {{
  border: 0.5pt solid {RULE};
  padding: 4.5pt 6pt;
  text-align: left;
  vertical-align: top;
  /* A long unbroken token, a URL or a SIRET, otherwise pushes the cell past its share
     and the whole table past the right margin, where the print simply clips it. */
  overflow-wrap: anywhere;
}}
th {{ background: #EEF3F8; color: {HEADING}; font-weight: 600; }}

/* Figures are scaled to the text column and never split across a page break. */
img {{ max-width: 100%; height: auto; display: block; margin: 10pt auto 4pt; }}
figure {{ margin: 12pt 0; page-break-inside: avoid; }}
figcaption {{ font-size: 9pt; color: {MUTED}; text-align: center; font-style: italic; }}

blockquote {{
  margin: 10pt 0; padding: 6pt 12pt;
  border-left: 2pt solid {RULE}; color: {MUTED};
}}

code {{ font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; font-size: 9pt; }}
pre {{ background: #F4F7FA; padding: 8pt; border-radius: 3pt; page-break-inside: avoid; }}
pre code {{ font-size: 8.5pt; }}

hr {{ border: 0; border-top: 0.5pt solid {RULE}; margin: 14pt 0; }}
"""

# The footer the brief asks for: the page AND the total, not a bare number.
PIED = f"""
<div style="width:100%;font-size:8pt;color:{MUTED};text-align:center;
            font-family:Inter,Helvetica,Arial,sans-serif;">
  <span class="pageNumber"></span>/<span class="totalPages"></span>
</div>
"""


def build(source_md: pathlib.Path, sortie_pdf: pathlib.Path, resource_path: str) -> None:
    with tempfile.TemporaryDirectory() as travail:
        html = pathlib.Path(travail) / 'dossier.html'
        css = pathlib.Path(travail) / 'dossier.css'
        css.write_text(FEUILLE, encoding='utf-8')

        # `--embed-resources` so the images travel inside the HTML. Chromium is handed a
        # file:// URL, and a relative path that resolves from the markdown's folder would
        # not resolve from the temporary one.
        commande = [
            'pandoc', str(source_md),
            '-o', str(html),
            '--from', 'markdown+pipe_tables',
            '--to', 'html5',
            '--standalone',
            '--embed-resources',
            '--css', str(css),
            '--resource-path', resource_path,
            '--metadata', 'lang=fr-FR',
            '--metadata', 'title=',
        ]
        resultat = subprocess.run(commande, capture_output=True, text=True)
        if resultat.returncode != 0:
            print(resultat.stderr, file=sys.stderr)
            sys.exit('pandoc a échoué sur la sortie HTML')

        imprimer(html, sortie_pdf)


def imprimer(html: pathlib.Path, sortie_pdf: pathlib.Path) -> None:
    """Prints the page with the Chromium that is already on this machine.

    Through NODE's Playwright and not Python's. Both bindings drive the same browser, but
    each downloads its own copy: the Python one asked for a fresh 150 Mo Chromium next to
    the one the application has used for months. One browser per machine is enough.
    """
    script = f'''
const {{ chromium }} = require('playwright');

(async () => {{
  const navigateur = await chromium.launch();
  const page = await navigateur.newPage();
  await page.goto({str(html.as_uri())!r}, {{ waitUntil: 'load' }});
  // Settles the print layout before the page count is measured. No web font is used:
  // the stack is system type, exactly as in the Word reference document.
  await page.emulateMedia({{ media: 'print' }});
  await page.pdf({{
    path: {str(sortie_pdf)!r},
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<div></div>',
    footerTemplate: {PIED!r},
    margin: {{
      top: '{MARGE_HAUT_MM}mm',
      bottom: '{MARGE_BAS_MM}mm',
      left: '{MARGE_LATERALE_MM}mm',
      right: '{MARGE_LATERALE_MM}mm',
    }},
  }});
  await navigateur.close();
}})().catch((erreur) => {{ console.error(erreur); process.exit(1); }});
'''
    # Playwright lives in the application workspace, the only place it is installed.
    app = HERE.parent.parent / '06-app' / 'theetiptop-contest'
    resultat = subprocess.run(
        ['node', '-e', script],
        capture_output=True, text=True, cwd=str(app),
    )
    if resultat.returncode != 0:
        print(resultat.stderr, file=sys.stderr)
        sys.exit('Chromium n\'a pas produit le PDF')


def main() -> None:
    if len(sys.argv) < 3:
        sys.exit('usage: build-pdf.py <fichier.md> <sortie.pdf> [resource-path]')
    source = pathlib.Path(sys.argv[1]).resolve()
    # Absolute, because the printing step runs Node from the application workspace: a
    # relative path would quietly land the PDF three folders away, and the only symptom
    # is a FileNotFoundError on the line that reports the file size.
    sortie = pathlib.Path(sys.argv[2]).resolve()
    resources = sys.argv[3] if len(sys.argv) > 3 else str(source.parent)

    build(source, sortie, resources)
    print(f'  {sortie.name}')
    print(f'  {sortie.stat().st_size / 1024:,.0f} Ko, A4 portrait, pagination 1/100'
          .replace(',', ' '))


if __name__ == '__main__':
    main()
