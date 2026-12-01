/*
 * Performance budget, asserted rather than observed.
 *
 *     node scripts/budget.mjs            fails the build if a page is over budget
 *
 * The brief asks the agency to take eco-responsibility into account, and the one lever a
 * brochure site actually has is weight: bytes not sent are energy not spent, on every
 * visit, for the life of the site. "We optimised the assets" is a sentence; a threshold
 * that turns a pipeline red is a commitment.
 *
 * What is measured is what a VISITOR downloads for one cold page load:
 *
 *   - the HTML, in its brotli form, because every current browser asks for it
 *   - every stylesheet and script the page references, also brotli
 *   - for each `<picture>`, the AVIF branch only, because that is the one a browser takes
 *     when it is offered; counting the WebP and the JPEG beside it would describe a
 *     visitor who downloads the same photograph three times
 *
 * Fonts are absent from the list because the site has none: it uses the system stack, and
 * that is the single largest weight decision on the project.
 */

import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

/** Kilobytes per page, transferred. Chosen from what the site weighs with room to grow. */
const BUDGET_KO = 120;

/** Extensions served pre-compressed by Nginx, see `nginx.conf`. */
const PRECOMPRESSED = new Set(['.html', '.css', '.js', '.svg']);

async function sizeOf(file) {
  // The brotli copy when there is one, since that is what crosses the network.
  if (PRECOMPRESSED.has(path.extname(file).toLowerCase())) {
    try {
      return (await stat(`${file}.br`)).size;
    } catch {
      // Below the compression floor in build.mjs; the plain file is what is served.
    }
  }
  return (await stat(file)).size;
}

/**
 * Lists the assets one page pulls in.
 *
 * A deliberately simple reader rather than a parser: the markup is ours, three files
 * long, and a regular expression that stops working is a regular expression we notice.
 * A site that grew past this would deserve a real parse, and the day it does the figure
 * below is what tells us.
 */
function referencedAssets(html) {
  const assets = new Set();

  for (const [, href] of html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/g)) {
    assets.add(href);
  }
  for (const [, href] of html.matchAll(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']stylesheet["']/g)) {
    assets.add(href);
  }
  for (const [, src] of html.matchAll(/<script[^>]+src=["']([^"']+)["']/g)) {
    assets.add(src);
  }

  // Inside a <picture>, the AVIF source wins and the <img> fallback is never fetched.
  for (const [, block] of html.matchAll(/<picture[\s\S]*?<\/picture>/g).map((m) => [null, m[0]])) {
    const avif = block.match(/srcset=["']([^"']+\.avif)["']/);
    if (avif) {
      assets.add(avif[1]);
      continue;
    }
    const fallback = block.match(/<img[^>]+src=["']([^"']+)["']/);
    if (fallback) assets.add(fallback[1]);
  }

  // Images outside any <picture>, plus the favicon, have no alternative encoding.
  const inPictures = html.match(/<picture[\s\S]*?<\/picture>/g)?.join('') ?? '';
  for (const [, src] of html.matchAll(/<img[^>]+src=["']([^"']+)["']/g)) {
    if (!inPictures.includes(src)) assets.add(src);
  }
  for (const [, href] of html.matchAll(/<link[^>]+rel=["']icon["'][^>]+href=["']([^"']+)["']/g)) {
    assets.add(href);
  }

  return [...assets].filter((asset) => !/^(https?:|data:|mailto:|tel:|#)/.test(asset));
}

/** Weight of each page in `dist`, in bytes transferred. */
export async function pages(dist) {
  const names = (await readdir(dist)).filter((name) => name.endsWith('.html'));
  const report = [];

  for (const name of names.sort()) {
    const file = path.join(dist, name);
    const html = await readFile(file, 'utf8');

    let bytes = await sizeOf(file);
    const assets = [];

    for (const asset of referencedAssets(html)) {
      const resolved = path.join(dist, asset);
      try {
        const size = await sizeOf(resolved);
        bytes += size;
        assets.push({ asset, size });
      } catch {
        // A missing asset is a dead reference, and that is the link checker's job to
        // report, with the line it sits on. Counting it as zero here would hide it.
      }
    }

    report.push({ name, bytes, assets });
  }

  return report;
}

async function main() {
  const dist = path.resolve(import.meta.dirname, '..', 'dist');
  const report = await pages(dist);
  const budget = BUDGET_KO * 1024;

  console.log(`Budget de poids : ${BUDGET_KO} ko transferes par page`);

  let over = 0;
  for (const page of report) {
    const ko = (page.bytes / 1024).toFixed(1);
    const part = ((page.bytes / budget) * 100).toFixed(0);
    const verdict = page.bytes <= budget ? 'ok ' : 'DEPASSE';
    if (page.bytes > budget) over += 1;

    console.log(`  ${verdict} ${page.name.padEnd(22)} ${ko.padStart(7)} ko  ${part} % du budget`);
    for (const asset of page.assets.sort((a, b) => b.size - a.size).slice(0, 3)) {
      console.log(`         ${asset.asset.padEnd(24)} ${(asset.size / 1024).toFixed(1)} ko`);
    }
  }

  if (over > 0) {
    console.error(`\n${over} page(s) au dessus du budget. Le build s'arrete ici.`);
    process.exit(1);
  }
  console.log('\nToutes les pages sont dans le budget.');
}

// Importable for the build report, runnable as a gate. Same code, one number.
if (process.argv[1] && process.argv[1].endsWith('budget.mjs')) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
