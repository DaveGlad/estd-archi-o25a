/**
 * Produces the web derivatives of the product photographs.
 *
 *   node tools/build-images.mjs
 *
 * Reads the source files from `04-design/produits/`, which hold the originals as the
 * photographer delivered them, and writes AVIF, WebP and JPEG into
 * `apps/web/public/produits/`. The originals stay out of the application: they weigh
 * between 1,5 and 2,4 Mo each and nothing should ever serve them.
 *
 * Why a script and not `next/image`.
 *
 * Next.js can optimise at request time, which means the production image needs `sharp`
 * installed and a writable cache, and the first visitor to each size pays the conversion.
 * For a handful of photographs that never change between deployments, converting once at
 * build time is cheaper everywhere: no runtime dependency, no cold-start penalty, and the
 * exact bytes that will be served are visible in the repository and reviewable.
 *
 * Three formats, in the order a browser should prefer them. AVIF is roughly half the
 * weight of WebP on photographs with wide flat areas, which is what a studio shot on a
 * plain background is. JPEG remains so that a browser that understands neither still gets
 * a picture rather than an empty box.
 */

import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import sharp from 'sharp';

const RACINE = path.resolve(import.meta.dirname, '..');
const SOURCES = path.resolve(RACINE, '..', '..', '04-design', 'produits');
const SORTIE = path.join(RACINE, 'apps', 'web', 'public', 'produits');

/**
 * Widths emitted, in CSS pixels.
 *
 * 560 is the width the band displays at on a large screen; 1120 covers the same slot on a
 * screen with two device pixels per CSS pixel. Nothing larger: the source is 2048 square
 * and a third size would only be downloaded by someone whose viewport cannot show it.
 */
const LARGEURS = [560, 1120];

/** Sizes for the thumbnail that sits on each prize card: 90 px displayed, and twice that. */
const LARGEURS_VIGNETTE = [180, 360];

/** The wide illustration of the prizes section. */
const A_CONVERTIR = ['coffret-decouverte-cinq-thes.jpg'];

/**
 * One photograph per prize, keyed by the rank the API returns.
 *
 * Rank and not label: the labels are editorial and get reworded, the rank is the order
 * filed with the bailiff and does not move. A rank that loses its photograph shows a card
 * without one rather than the wrong product.
 */
const VIGNETTES = {
  1: 'coffret-noel-recettes.jpg',
  2: 'boite-sveltae-minceur.jpg',
  3: 'coffret-prestige-cinq-boites.jpg',
  4: 'coffret-foret-six-boites.jpg',
  5: 'coffret-decouverte-cinq-thes.jpg',
};

function ko(octets) {
  return `${(octets / 1024).toFixed(0)} ko`;
}

async function main() {
  await mkdir(SORTIE, { recursive: true });

  const disponibles = await readdir(SOURCES);
  const manquants = A_CONVERTIR.filter((nom) => !disponibles.includes(nom));
  if (manquants.length > 0) {
    console.error(`Source absente de 04-design/produits : ${manquants.join(', ')}`);
    process.exit(1);
  }

  for (const nom of A_CONVERTIR) {
    const source = path.join(SOURCES, nom);
    const base = nom.replace(/\.[a-z]+$/i, '');
    const origine = (await stat(source)).size;

    console.log(`${nom}, ${ko(origine)}`);

    for (const largeur of LARGEURS) {
      // `withoutEnlargement` so a source smaller than the target is left alone rather
      // than upscaled into something blurrier than the file it came from.
      const redimensionne = sharp(source).resize({ width: largeur, withoutEnlargement: true });

      const sorties = [
        ['avif', redimensionne.clone().avif({ quality: 58, effort: 6 })],
        ['webp', redimensionne.clone().webp({ quality: 78 })],
        ['jpg', redimensionne.clone().jpeg({ quality: 82, progressive: true, mozjpeg: true })],
      ];

      for (const [extension, pipeline] of sorties) {
        const cible = path.join(SORTIE, `${base}-${largeur}.${extension}`);
        const { size } = await pipeline.toFile(cible);
        console.log(`  ${path.basename(cible).padEnd(42)} ${ko(size)}`);
      }
    }
  }

  console.log('\nVignettes des lots');
  for (const [rang, fichier] of Object.entries(VIGNETTES)) {
    const source = path.join(SOURCES, fichier);
    if (!disponibles.includes(fichier)) {
      console.error(`  rang ${rang} : source absente, ${fichier}`);
      process.exit(1);
    }

    for (const largeur of LARGEURS_VIGNETTE) {
      // `fit: 'inside'` and not a crop. These are studio shots on a plain ground, each
      // composed differently: a square crop beheads the tall Christmas box and leaves the
      // flat SVELTAE carton swimming. Fitting inside keeps every product whole, and the
      // card gives them a common height.
      const redimensionne = sharp(source).resize({
        width: largeur,
        height: largeur,
        fit: 'inside',
        withoutEnlargement: true,
      });

      const sorties = [
        ['avif', redimensionne.clone().avif({ quality: 56, effort: 6 })],
        ['webp', redimensionne.clone().webp({ quality: 76 })],
        ['jpg', redimensionne.clone().jpeg({ quality: 80, progressive: true, mozjpeg: true })],
      ];

      for (const [extension, pipeline] of sorties) {
        const cible = path.join(SORTIE, `lot-${rang}-${largeur}.${extension}`);
        const { size } = await pipeline.toFile(cible);
        console.log(`  ${path.basename(cible).padEnd(42)} ${ko(size)}`);
      }
    }
  }

  await ecrireModuleMarque();
}

/**
 * Emits the brand lockup as a TypeScript module holding its base64.
 *
 * The social card is drawn by `next/og`, which renders through Satori: Satori resolves an
 * `<img>` from a URL or a data URI and cannot follow a bundler import, so the bytes have
 * to reach it as a string.
 *
 * Reading the file at request time was the first attempt and it is fragile in three
 * different ways. `process.cwd()` is the workspace root under one command and the
 * application directory under another, so the path that works in development breaks the
 * build. And `output: 'standalone'` rearranges `public/` inside the image, so a path that
 * survives both still misses in the container.
 *
 * A generated module has none of those failure modes: the bytes are resolved once, here,
 * and what ships is a string the bundler carries like any other.
 */
async function ecrireModuleMarque() {
  const source = path.join(RACINE, 'apps', 'web', 'public', 'marque', 'horizontal-clair-480.png');
  const base64 = (await readFile(source)).toString('base64');
  const cible = path.join(RACINE, 'apps', 'web', 'src', 'app', 'marque-partage.ts');

  await writeFile(
    cible,
    `/* Généré par tools/build-images.mjs. Ne pas modifier à la main. */\n` +
      `/* Le verrou horizontal de la marque, pour l'image de partage dessinée par Satori. */\n` +
      `export const MARQUE_PARTAGE = '${base64}';\n`,
    'utf8',
  );
  console.log(`\n  ${path.basename(cible).padEnd(42)} ${ko(base64.length)}`);
}

main().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
