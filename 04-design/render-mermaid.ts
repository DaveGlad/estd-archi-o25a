/**
 * Renders every Mermaid block of the two dossiers to PNG.
 *
 *   cd 06-app/theetiptop-contest
 *   npx tsx ../../04-design/render-mermaid.ts
 *
 * WHY THIS EXISTS.
 *
 * The sections carry their diagrams as ```mermaid fences, which is the right place for
 * them: the source is reviewable in git, a correction is a one-line diff, and nobody has
 * to open a drawing tool to fix an arrow. What nobody checked is what pandoc does with
 * that fence. It does nothing. It has no Mermaid filter, so the block travels through to
 * the Word file and then to the PDF as a verbatim code listing.
 *
 * The consequence was in the dossier handed in: page 85 of the cahier des charges shows
 * `erDiagram CONTEST ||--o{ PRIZE : "propose"` printed as text, under the heading
 * "Diagramme entité-association". Five figures were in that state, and every one of them
 * is a figure the brief asks for.
 *
 * So the fences stay, and this renders them. The assemblers then swap each fence for the
 * image produced here, which keeps one source of truth and puts a real diagram on the page.
 *
 * WHY A SEPARATE PACKAGE RATHER THAN THE APPLICATION WORKSPACE.
 *
 * Mermaid is a dependency of the DOSSIER, not of the contest site. Adding it to the
 * application would ship a diagramming library in the dependency tree of something that
 * serves tea, and would make building the dossier require installing the application.
 * `04-design/package.json` holds it instead.
 *
 * Playwright is borrowed from the application workspace rather than installed twice, for
 * the reason written at length in render-png.ts: a second copy is about 300 Mo of browser.
 */

import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const RACINE = join(HERE, '..');

const requireDepuisApp = createRequire(
  join(RACINE, '06-app', 'theetiptop-contest', 'package.json'),
);
const { chromium } = requireDepuisApp('playwright') as typeof import('playwright');

/** Mermaid, resolved from this folder's own node_modules. */
const MERMAID = join(HERE, 'node_modules', 'mermaid', 'dist', 'mermaid.min.js');

/** Where the images land, and where the assemblers look for them. */
const SORTIE = join(HERE, 'png', 'mermaid');

/**
 * The sections scanned, in dossier order.
 *
 * Listed rather than globbed: a glob would silently start rendering a fence added to a
 * file nobody meant to include, and the assemblers resolve these names exactly.
 */
const SECTIONS = [
  join(RACINE, '02-cahier-des-charges', 'sections', 'E-cahier-des-charges-fonctionnel.md'),
  join(RACINE, '02-cahier-des-charges', 'sections', 'E5-mcd-mld.md'),
  join(RACINE, '03-cahier-specifications-techniques', 'sections'),
];

/**
 * The dossier's palette, so a Mermaid figure and the Lucid MCD next to it do not look like
 * they came from two different documents.
 */
const THEME = {
  primaryColor: '#eaf2ec',
  primaryBorderColor: '#2e5e4e',
  primaryTextColor: '#000000',
  lineColor: '#33475b',
  secondaryColor: '#fbf4e8',
  tertiaryColor: '#f4f6f8',
  fontFamily: '"Helvetica Neue", Helvetica, Arial, sans-serif',
  fontSize: '15px',
};

/** Extracts the fenced Mermaid blocks of a markdown file, in order. */
export function blocsMermaid(markdown: string): string[] {
  const blocs: string[] = [];
  const motif = /^```mermaid[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm;
  let trouve: RegExpExecArray | null;
  while ((trouve = motif.exec(markdown)) !== null) blocs.push(trouve[1]!.trimEnd());
  return blocs;
}

/**
 * The image name a given block gets.
 *
 * Derived from the section's file name and the block's rank, so it is stable: inserting a
 * paragraph does not renumber the figures, and the assemblers can compute the same name
 * without reading this file.
 */
export function nomImage(fichierSection: string, rang: number): string {
  const base = fichierSection.replace(/\.md$/, '');
  return `${base}-${String(rang + 1).padStart(2, '0')}.png`;
}

function fichiersSections(): string[] {
  const fichiers: string[] = [];
  for (const chemin of SECTIONS) {
    if (!existsSync(chemin)) continue;
    if (chemin.endsWith('.md')) {
      fichiers.push(chemin);
      continue;
    }
    // A directory: take every section inside it.
    for (const f of readdirSync(chemin).filter((n) => n.endsWith('.md')).sort()) {
      fichiers.push(join(chemin, f));
    }
  }
  return fichiers;
}

async function main(): Promise<void> {
  const travaux: { source: string; code: string; cible: string; nom: string }[] = [];

  for (const fichier of fichiersSections()) {
    const blocs = blocsMermaid(readFileSync(fichier, 'utf8'));
    blocs.forEach((code, rang) => {
      const nom = nomImage(fichier.split('/').pop()!, rang);
      travaux.push({ source: fichier, code, cible: join(SORTIE, nom), nom });
    });
  }

  if (travaux.length === 0) {
    console.log('  aucun bloc mermaid trouve');
    return;
  }

  mkdirSync(SORTIE, { recursive: true });

  const bundleMermaid = readFileSync(MERMAID, 'utf8');

  const navigateur = await chromium.launch();
  try {
    // `deviceScaleFactor: 2`, because these figures are scaled down to the width of an A4
    // column. At 1 the arrowheads survive and the labels turn to mush.
    const page = await navigateur.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 2 });

    for (const travail of travaux) {
      await page.setContent(
        `<!DOCTYPE html><meta charset="utf-8">` +
          `<style>html,body{margin:0;padding:24px;background:#fff}` +
          `#sortie svg{display:block;height:auto}</style>` +
          `<div id="sortie"></div>`,
        { waitUntil: 'load' },
      );
      // The bundle is INJECTED, not linked.
      //
      // `addScriptTag({url: 'file://…'})` is refused: setContent gives the page an
      // about:blank origin, and a file:// script is cross-origin to it. Reading the 2.6 Mo
      // bundle once and handing over its text sidesteps the question entirely.
      await page.addScriptTag({ content: bundleMermaid });

      const erreur = await page.evaluate(
        async ([code, theme]) => {
          // The esbuild bundle publishes a namespace object rather than a plain global,
          // and the module's own entry point is its default export.
          const espace = (globalThis as unknown as Record<string, any>)['__esbuild_esm_mermaid_nm']?.['mermaid'];
          const mermaid = espace?.default ?? espace;
          if (!mermaid?.render) return 'mermaid introuvable apres injection du bundle';
          mermaid.initialize({ startOnLoad: false, theme: 'base', themeVariables: theme, securityLevel: 'strict' });
          try {
            const { svg } = await mermaid.render('figure', code as string);
            document.getElementById('sortie')!.innerHTML = svg;
            return null;
          } catch (e) {
            return String(e);
          }
        },
        [travail.code, THEME] as [string, typeof THEME],
      );

      if (erreur !== null) {
        console.error(`  ECHEC ${travail.nom}\n    ${erreur.split('\n')[0]}`);
        process.exitCode = 1;
        continue;
      }

      // The SVG itself is screenshotted, not the page: Mermaid sizes the figure to its
      // content, and a full-page shot would pad every diagram to the viewport.
      const svg = page.locator('#sortie svg');
      await svg.screenshot({ path: travail.cible });

      const boite = await svg.boundingBox();
      console.log(
        `  ${travail.nom.padEnd(46)} ${Math.round(boite?.width ?? 0)} x ${Math.round(boite?.height ?? 0)} px` +
          `   (${relative(RACINE, travail.source)})`,
      );
    }
  } finally {
    await navigateur.close();
  }

  console.log(`\n  ${travaux.length} figures ecrites dans 04-design/png/mermaid/`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
