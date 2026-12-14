/*
 * Builds `src` into `dist`, and reports what that cost in bytes.
 *
 *     node scripts/build.mjs
 *
 * On a brochure site this script IS the build. There is no framework doing it as a side
 * effect, which is the whole reason requirement 4a, "optimisation des ressources", gets a
 * stage of its own in this project's pipeline and not in the client's.
 *
 * Why a script rather than a chain of `npx` calls in the Jenkinsfile.
 *
 * The first version of the pipeline ran html-minifier-terser, lightningcss, terser,
 * sharp-cli, then `gzip` and `brotli` as shell commands. Two problems, both found by
 * running it. `brotli` is not in `node:24-alpine`, so the stage died on a binary nobody had
 * declared anywhere. And a build a developer cannot reproduce on their own machine is a
 * build that only the CI understands, which is the opposite of requirement n° 5.
 *
 * Everything below runs from `package.json` dependencies plus Node's own zlib, which has
 * had Brotli built in since v11. `npm run build` does locally exactly what the pipeline
 * does, byte for byte.
 */

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';
import { constants, brotliCompress, gzip } from 'node:zlib';
import { promisify } from 'node:util';
import { cp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

import { minify as minifyHtml } from 'html-minifier-terser';
import { minify as minifyJs } from 'terser';
import sharp from 'sharp';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

const ROOT = path.resolve(import.meta.dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');

/** Extensions worth pre-compressing. Images and fonts are already compressed. */
const COMPRESSIBLE = new Set(['.html', '.css', '.js', '.svg', '.json', '.xml', '.txt']);

/** Below this, a compressed copy costs more than it saves once headers are counted. */
const COMPRESSION_FLOOR = 1024;

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else files.push(full);
  }
  return files;
}

async function weigh(dir) {
  const files = await walk(dir);
  let total = 0;
  for (const file of files) total += (await stat(file)).size;
  return { files: files.length, bytes: total };
}

function ko(bytes) {
  return `${(bytes / 1024).toFixed(1)} ko`;
}

/* ------------------------------------------------------------------ 1. markup */

async function buildHtml() {
  const pages = (await readdir(SRC)).filter((name) => name.endsWith('.html'));

  for (const page of pages) {
    const source = await readFile(path.join(SRC, page), 'utf8');
    const output = await minifyHtml(source, {
      collapseWhitespace: true,
      removeComments: true,
      minifyCSS: true,
      minifyJS: true,
      // Left alone deliberately. Removing quotes and optional tags shaves a few hundred
      // bytes and produces markup that html-validate reads differently from the source,
      // so a defect found in `dist` no longer points at a line in `src`.
      removeAttributeQuotes: false,
      removeOptionalTags: false,
      // `type="text/css"` and friends are the default in HTML5 and cost bytes on every page.
      removeRedundantAttributes: true,
      useShortDoctype: true,
    });
    await writeFile(path.join(DIST, page), output);
  }

  return pages.length;
}

/* ------------------------------------------------------------------ 2. styles */

async function buildCss() {
  // lightningcss is imported through its Node binding rather than its CLI, so the build
  // needs no binary on PATH and fails at import time rather than halfway through.
  const { bundleAsync, browserslistToTargets } = await import('lightningcss');
  const browserslist = (await import('browserslist')).default;

  const result = await bundleAsync({
    filename: path.join(SRC, 'css', 'style.css'),
    minify: true,
    // The same browser list a developer would read from package.json, so "what we support"
    // is one statement and not two that drift.
    targets: browserslistToTargets(browserslist('> 0.25%, last 2 versions, not dead')),
  });

  await mkdir(path.join(DIST, 'css'), { recursive: true });
  await writeFile(path.join(DIST, 'css', 'style.css'), result.code);
  return result.code.length;
}

/* ------------------------------------------------------------------ 3. script */

async function buildJs() {
  const source = await readFile(path.join(SRC, 'js', 'app.js'), 'utf8');
  const result = await minifyJs(source, {
    compress: { passes: 2 },
    mangle: true,
    format: { comments: false },
  });

  if (!result.code) throw new Error('terser n\'a rien produit');

  await mkdir(path.join(DIST, 'js'), { recursive: true });
  await writeFile(path.join(DIST, 'js', 'app.js'), result.code);
  return result.code.length;
}

/* ------------------------------------------------------------------ 4. images */

async function buildImages() {
  const dir = path.join(SRC, 'img');
  const out = path.join(DIST, 'img');
  await mkdir(out, { recursive: true });

  const names = await readdir(dir);
  const report = [];

  for (const name of names) {
    const from = path.join(dir, name);
    const ext = path.extname(name).toLowerCase();

    // SVG is already a text format; it is copied and pre-compressed with the rest.
    if (ext === '.svg') {
      await cp(from, path.join(out, name));
      continue;
    }

    if (!['.jpg', '.jpeg', '.png'].includes(ext)) continue;

    const base = name.slice(0, -ext.length);
    const original = (await stat(from)).size;

    // AVIF and WebP beside the original, never instead of it: `<picture>` offers the modern
    // formats and a browser that understands neither still gets a file it can draw.
    await sharp(from).avif({ quality: 58, effort: 5 }).toFile(path.join(out, `${base}.avif`));
    await sharp(from).webp({ quality: 76 }).toFile(path.join(out, `${base}.webp`));
    await sharp(from).jpeg({ quality: 82, progressive: true, mozjpeg: true })
      .toFile(path.join(out, `${base}${ext}`));

    report.push({
      name,
      original,
      avif: (await stat(path.join(out, `${base}.avif`))).size,
      webp: (await stat(path.join(out, `${base}.webp`))).size,
    });
  }

  return report;
}

/* ------------------------------------------------------- 5. pre-compression */

async function precompress() {
  const files = (await walk(DIST)).filter(
    (file) => COMPRESSIBLE.has(path.extname(file).toLowerCase()),
  );

  let saved = 0;
  let count = 0;

  for (const file of files) {
    const data = await readFile(file);
    if (data.length < COMPRESSION_FLOOR) continue;

    // Maximum effort, because this runs once at build time and the result is served
    // thousands of times. Compressing per request would be the opposite trade.
    const [gz, br] = await Promise.all([
      gzipAsync(data, { level: constants.Z_BEST_COMPRESSION }),
      brotliAsync(data, {
        params: {
          [constants.BROTLI_PARAM_QUALITY]: 11,
          [constants.BROTLI_PARAM_SIZE_HINT]: data.length,
        },
      }),
    ]);

    await writeFile(`${file}.gz`, gz);
    await writeFile(`${file}.br`, br);

    saved += data.length - br.length;
    count += 1;
  }

  return { count, saved };
}

/* ------------------------------------------------------------- 6. manifest */

async function manifest() {
  // Written so a deployed build can be identified. Without it, "which commit is online"
  // is answered by looking at a container tag and hoping nobody pushed over it.
  const files = (await walk(DIST)).filter((file) => !/\.(gz|br)$/.test(file));
  const lines = [];

  for (const file of files.sort()) {
    const data = await readFile(file);
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 16);
    lines.push(`${hash}  ${path.relative(DIST, file)}  ${data.length}`);
  }

  const commit = process.env.GIT_COMMIT ?? process.env.COMMIT_SHA ?? 'local';
  const body = [`commit=${commit.slice(0, 12)}`, `files=${files.length}`, 'entries:', ...lines];
  await writeFile(path.join(DIST, 'build-manifest.txt'), `${body.join('\n')}\n`);
}

/* ------------------------------------------------------------------ main */

async function main() {
  const before = await weigh(SRC);

  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });

  const pages = await buildHtml();
  const cssBytes = await buildCss();
  const jsBytes = await buildJs();
  const images = await buildImages();
  const compressed = await precompress();
  await manifest();

  const after = await weigh(DIST);

  console.log('Construction du site vitrine');
  console.log(`  ${pages} pages, css ${ko(cssBytes)}, js ${ko(jsBytes)}`);
  for (const image of images) {
    console.log(
      `  ${image.name.padEnd(14)} ${ko(image.original)} -> avif ${ko(image.avif)}, webp ${ko(image.webp)}`,
    );
  }
  console.log(`  ${compressed.count} fichiers pre compresses, ${ko(compressed.saved)} economises en brotli`);
  console.log(`  source ${ko(before.bytes)} sur ${before.files} fichiers`);
  console.log(`  sortie ${ko(after.bytes)} sur ${after.files} fichiers, variantes comprises`);

  /*
   * The number reported is what a VISITOR downloads, not what the directory weighs.
   *
   * The first version printed `dist` against `src` and announced a gain of minus 7.8 %,
   * because `dist` holds three encodings of every image and two compressed copies of every
   * text file. All of those exist so the browser can take ONE of them, and a figure that
   * adds them together describes a visitor who downloads the site five times.
   *
   * Measured per page by `scripts/budget.mjs`, which is also what the pipeline asserts
   * against. A build report and a build gate reading the same number is deliberate: a
   * threshold computed differently from the figure on screen is a threshold nobody trusts.
   */
  const { pages: measured } = await import('./budget.mjs');
  const mesures = await measured(DIST);
  console.log('  poids reellement transfere, brotli et avif compris :');
  for (const page of mesures) {
    console.log(`    ${page.name.padEnd(22)} ${ko(page.bytes)}`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
