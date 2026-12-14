/**
 * Checks a deployed environment from the outside, over its real public URL.
 *
 *   # one hostname, path prefixes
 *   node tools/smoke-prod.mjs https://srv1581779.hstgr.cloud
 *
 *   # three subdomains, one certificate each
 *   node tools/smoke-prod.mjs https://dsp5-archi-o25a-15m-g3.fr \
 *     --api https://api.dsp5-archi-o25a-15m-g3.fr \
 *     --admin https://admin.dsp5-archi-o25a-15m-g3.fr
 *
 * Called by the pipeline immediately after the production deployment. Unlike every other
 * test in this repository it asserts nothing about behaviour: it asks whether the three
 * applications are actually reachable at the addresses a user types, which is the one
 * thing nothing else in the chain verified.
 *
 * WHY THIS EXISTS.
 *
 * The back office was unreachable in production for four releases. Every stage was green,
 * the containers reported healthy, and `https://.../backoffice` answered "404: This page
 * could not be found" on every path. Three separate things let it through:
 *
 *   - the image was built with an empty `basePath`, so Next.js served `/connexion` while
 *     Traefik routed `/backoffice/connexion`;
 *   - the container health check accepted any status below 500, and 404 is below 500, so
 *     the orchestrator was told the application was fine;
 *   - the functional suite runs against dev, which is reached directly on its own port
 *     with no prefix, so the prefix was never exercised anywhere.
 *
 * Each of those is fixed at its source. This file is the backstop: the assertion that the
 * deployed thing answers where it is published, made against the public URL rather than a
 * loopback port, because the loopback is exactly what hid the problem.
 *
 * Every check runs before anything is reported, so one run lists everything that is wrong
 * instead of stopping at the first failure and hiding the rest.
 */

const TIMEOUT_MS = 20_000;

/**
 * How long a name is allowed to take before it answers at all.
 *
 * A HOSTNAME SERVED FOR THE FIRST TIME HAS NO CERTIFICATE YET.
 *
 * Traefik asks Let's Encrypt for one when the first request for that name arrives, and the
 * TLS-ALPN exchange takes a few seconds. This check runs two seconds after the containers
 * report healthy, so on the deployment that introduces a new hostname it arrives first and
 * the handshake fails. `fetch` reports that as a flat "fetch failed", indistinguishable
 * from a dead server.
 *
 * It happened on v1.0.8, the move to the real domains: `deploy.sh` printed
 * "prod is running v1.0.8", and this file then reported five failures on a production that
 * answered every one of them correctly a minute later. A green deployment marked FAILURE
 * is worse than a red one, because the next person reads it as "do not trust the deploy".
 *
 * So a CONNECTION failure is retried, and a wrong STATUS CODE is not. The distinction is
 * the whole point: 404 on the back office means the image carries the wrong basePath, and
 * retrying it for ninety seconds would only delay the bad news.
 */
const ATTENTE_TLS_MS = 90_000;
const PAUSE_MS = 3_000;

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * What must answer, and with what.
 *
 * TWO SHAPES, AND THE CHECK HAS TO KNOW WHICH ONE IT IS LOOKING AT.
 *
 * On one hostname the API lives on `/v1` and the back office under `/backoffice`, and the
 * prefix is baked into the admin image at compile time. On three subdomains each
 * application is served from the root of its own name, and that same prefix must be
 * ABSENT. The two mistakes are symmetric, they produce the identical symptom -- a login
 * page that answers 404 on every path -- and the pipeline was green through four releases
 * of the first one.
 *
 * So the shape is passed in rather than assumed, and the expectations follow it.
 *
 * Redirects are followed: the public site legitimately redirects a trailing slash, and the
 * question here is whether a visitor arrives somewhere, not how many hops it took.
 */
function checksFor({ site, api, admin }) {
  const sousDomaines = api !== site || admin !== site;
  return {
    sousDomaines,
    checks: [
      { origin: site, path: '/', expect: 200, what: 'site public' },
      { origin: api, path: '/health', expect: 200, what: 'sante de l API' },
      { origin: api, path: '/v1/contest', expect: 200, what: 'API du concours' },
      {
        origin: admin,
        path: sousDomaines ? '/connexion' : '/backoffice/connexion',
        expect: 200,
        what: 'back-office',
      },
    ],
  };
}

/**
 * The back office's assets have to match its routing.
 *
 * A `basePath` set for routing but missing from the asset URLs gives a login page that
 * returns 200 and renders unstyled, with every script 404ing. It would pass the status
 * check above and be useless, so the markup is read as well.
 *
 * `absent` is the other half, and it is the one the move to subdomains can break: an admin
 * image still built with `/backoffice` and served from the root of `admin.<domaine>` emits
 * `/backoffice/_next/...` for assets that live at `/_next/...`. Asserting only that
 * `/_next/` appears would not catch it, because `/backoffice/_next/` contains `/_next/`.
 */
function assetCheckFor({ admin }, sousDomaines) {
  return sousDomaines
    ? {
        origin: admin,
        path: '/connexion',
        needle: '/_next/',
        absent: '/backoffice/_next/',
        what: 'ressources du back-office, servies a la racine',
      }
    : {
        origin: admin,
        path: '/backoffice/connexion',
        needle: '/backoffice/_next/',
        absent: null,
        what: 'prefixe des ressources du back-office',
      };
}

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches, retrying only while the host refuses to talk at all.
 *
 * Returns the response as soon as one arrives, whatever its status. The caller decides
 * whether that status is acceptable, and it never gets a second chance to be wrong.
 */
async function fetchAvecAttente(url, limiteMs) {
  const limite = Date.now() + limiteMs;
  let derniere;
  for (;;) {
    try {
      return await fetchWithTimeout(url);
    } catch (error) {
      derniere = error;
      if (Date.now() + PAUSE_MS >= limite) throw derniere;
      await dormir(PAUSE_MS);
    }
  }
}

/** `--api <url>` / `--admin <url>`, each falling back to the site's own origin. */
function lireArguments(argv) {
  const sansSlash = (u) => u.replace(/\/+$/, '');
  const positionnels = [];
  const nommes = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--api' || argv[i] === '--admin') {
      nommes[argv[i].slice(2)] = argv[i + 1];
      i += 1;
    } else {
      positionnels.push(argv[i]);
    }
  }
  const site = positionnels[0];
  if (!site) return null;
  return {
    site: sansSlash(site),
    api: sansSlash(nommes.api ?? site),
    admin: sansSlash(nommes.admin ?? site),
  };
}

async function main() {
  const cibles = lireArguments(process.argv.slice(2));
  if (!cibles) {
    console.error('usage: node tools/smoke-prod.mjs <site-url> [--api <url>] [--admin <url>]');
    process.exit(2);
  }

  const { sousDomaines, checks } = checksFor(cibles);
  const vues = new Set();
  const assetCheck = assetCheckFor(cibles, sousDomaines);
  const failures = [];

  console.log(
    `  verification de ${cibles.site}` +
      (sousDomaines ? `, ${cibles.api}, ${cibles.admin}  (sous-domaines)` : '  (hote unique)'),
  );

  for (const check of checks) {
    // The origin is printed with the path: on subdomains the same `/connexion` can come
    // from two different hosts, and a line that shows only the path says nothing.
    const etiquette = `${check.origin.replace(/^https?:\/\//, '')}${check.path}`;
    let status;
    try {
      // Only the first call to a given origin waits: once one name has answered, the
      // certificate is there and a later timeout is a real one.
      const attente = vues.has(check.origin) ? 0 : ATTENTE_TLS_MS;
      vues.add(check.origin);
      status = (await fetchAvecAttente(`${check.origin}${check.path}`, attente)).status;
    } catch (error) {
      failures.push(`${check.what} (${etiquette}) : injoignable, ${error.message}`);
      console.log(`    ECHEC  ${etiquette.padEnd(46)} injoignable`);
      continue;
    }

    if (status === check.expect) {
      console.log(`    ok     ${etiquette.padEnd(46)} ${String(status)}  ${check.what}`);
    } else {
      failures.push(`${check.what} (${etiquette}) : ${String(status)}, attendu ${String(check.expect)}`);
      console.log(`    ECHEC  ${etiquette.padEnd(46)} ${String(status)}, attendu ${String(check.expect)}`);
    }
  }

  try {
    const markup = await (
      await fetchAvecAttente(`${assetCheck.origin}${assetCheck.path}`, ATTENTE_TLS_MS)
    ).text();

    if (!markup.includes(assetCheck.needle)) {
      failures.push(`${assetCheck.what} : "${assetCheck.needle}" absent du HTML servi`);
      console.log(`    ECHEC  ${'ressources'.padEnd(46)} ${assetCheck.needle} absent`);
    } else if (assetCheck.absent && markup.includes(assetCheck.absent)) {
      // The image still carries a basePath it must no longer have.
      failures.push(
        `${assetCheck.what} : "${assetCheck.absent}" present, l'image porte encore NEXT_BASE_PATH`,
      );
      console.log(`    ECHEC  ${'ressources'.padEnd(46)} ${assetCheck.absent} en trop`);
    } else {
      console.log(`    ok     ${'ressources'.padEnd(46)} ${assetCheck.needle}`);
    }
  } catch (error) {
    failures.push(`${assetCheck.what} : illisible, ${error.message}`);
    console.log(`    ECHEC  ${'ressources'.padEnd(46)} illisible`);
  }

  if (failures.length > 0) {
    console.error(`\n  ${String(failures.length)} verification(s) en echec :`);
    for (const failure of failures) console.error(`    - ${failure}`);
    process.exit(1);
  }

  console.log(`\n  ${String(checks.length + 1)} verifications passees`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
