/**
 * Renders every design SVG to a PNG fit for insertion in the cahier des charges.
 *
 *   cd 06-app/theetiptop-contest
 *   npx tsx ../../04-design/render-png.ts
 *
 * Covers `logo/concepts`, `logo/final`, `zoning` and `wireframes`. The mockups are
 * already PNG, produced from the integrated front end, and are left alone.
 *
 * Chromium rather than a dedicated converter, for the same reason as the diagrams of the
 * technical specification: the project already carries Playwright for its functional
 * suite. Adding rsvg, cairosvg or Inkscape to turn twenty files into twenty images would
 * be a new dependency on every machine that has to rebuild the dossier, to do a job the
 * browser already does correctly.
 *
 * `deviceScaleFactor: 2`, because these figures are scaled down to the width of an A4
 * column. At 1 the shapes survive and the small labels of a wireframe turn to mush.
 *
 * A white background is forced. Most of these SVGs declare no background of their own,
 * which is correct for a vector asset and wrong in a Word document: the transparent areas
 * come out black on some viewers and the logo disappears entirely on a dark theme.
 */

import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));

/**
 * Playwright, resolved from the application workspace.
 *
 * A plain `import { chromium } from 'playwright'` resolves relative to THIS file, and
 * `04-design/` has no node_modules: the script died on `Cannot find module 'playwright'`
 * even when launched from the application directory, because module resolution follows
 * the importer and not the working directory.
 *
 * Pointing at the one workspace where Playwright is installed is deliberate. The
 * alternative is a second installation, roughly 300 Mo of browser, so that a folder of
 * design assets can render twenty images.
 */
const requireDepuisApp = createRequire(
  join(HERE, '..', '06-app', 'theetiptop-contest', 'package.json'),
);
const { chromium } = requireDepuisApp('playwright') as typeof import('playwright');

/** Folders scanned, in the order the dossier presents them. */
const DOSSIERS = ['logo/concepts', 'logo/final', 'zoning', 'wireframes'];

/** Where the PNGs land, so the originals stay a clean set of vector sources. */
const SORTIE = join(HERE, 'png');

/**
 * Reads the pixel size of an SVG.
 *
 * `width` and `height` first, `viewBox` as a fallback: several of these assets declare
 * only a viewBox, which is good practice for something meant to scale, and leaves the
 * renderer with no intrinsic size to screenshot.
 */
function dimensions(svg: string): { width: number; height: number } {
  const w = svg.match(/\bwidth="(\d+(?:\.\d+)?)(?:px)?"/);
  const h = svg.match(/\bheight="(\d+(?:\.\d+)?)(?:px)?"/);
  if (w && h) {
    return { width: Math.ceil(Number(w[1])), height: Math.ceil(Number(h[1])) };
  }

  const box = svg.match(/viewBox="[\d.\-\s]*?([\d.]+)\s+([\d.]+)"/);
  if (box) {
    return { width: Math.ceil(Number(box[1])), height: Math.ceil(Number(box[2])) };
  }

  throw new Error('SVG sans width/height ni viewBox exploitable');
}

async function main(): Promise<void> {
  const travaux: { source: string; cible: string; nom: string }[] = [];

  for (const dossier of DOSSIERS) {
    const chemin = join(HERE, dossier);
    if (!existsSync(chemin)) continue;

    const cible = join(SORTIE, dossier.replace('/', '-'));
    mkdirSync(cible, { recursive: true });

    for (const fichier of readdirSync(chemin).filter((f) => f.endsWith('.svg')).sort()) {
      travaux.push({
        source: join(chemin, fichier),
        cible: join(cible, fichier.replace(/\.svg$/, '.png')),
        nom: `${dossier}/${fichier}`,
      });
    }
  }

  if (travaux.length === 0) {
    console.error('Aucun SVG trouve dans ' + DOSSIERS.join(', '));
    process.exit(1);
  }

  const navigateur = await chromium.launch();
  try {
    for (const travail of travaux) {
      const svg = readFileSync(travail.source, 'utf8');
      const { width, height } = dimensions(svg);

      const page = await navigateur.newPage({
        viewport: { width, height },
        deviceScaleFactor: 2,
      });

      // The SVG is INLINED in a small HTML page rather than opened directly.
      //
      // Navigating to a `.svg` file gives a document whose root element is the `<svg>`
      // itself: there is no `<head>`, so `addStyleTag` fails with "Cannot read properties
      // of null", and there is no way to impose the white background these assets need.
      // Wrapping them costs three lines and makes the background, the margins and the
      // intrinsic size all explicit.
      await page.setContent(
        `<!DOCTYPE html><meta charset="utf-8">` +
          `<style>html,body{margin:0;padding:0;background:#fff}` +
          `svg{display:block;width:${String(width)}px;height:${String(height)}px}</style>` +
          svg,
        { waitUntil: 'load' },
      );
      await page.screenshot({ path: travail.cible, fullPage: false });
      await page.close();

      console.log(`  ${travail.nom.padEnd(44)} ${width} x ${height} px`);
    }
  } finally {
    await navigateur.close();
  }

  console.log(`\n  ${travaux.length} images ecrites dans 04-design/png/`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
