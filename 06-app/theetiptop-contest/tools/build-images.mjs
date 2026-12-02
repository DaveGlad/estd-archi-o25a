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

import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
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

/** Files to convert. Anything else in the source folder is a working asset, not a page. */
const A_CONVERTIR = ['coffret-decouverte-cinq-thes.jpg'];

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
}

main().catch((erreur) => {
  console.error(erreur);
  process.exit(1);
});
