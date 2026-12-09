/**
 * Checks a deployed environment from the outside, over its real public URL.
 *
 *   node tools/smoke-prod.mjs https://srv1581779.hstgr.cloud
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
 * What must answer, and with what.
 *
 * `/backoffice/connexion` carries the prefix on purpose: the bug this file exists for was
 * invisible to any check that did not. Redirects are followed, because the public site
 * legitimately redirects a trailing slash, and the question here is whether a visitor
 * arrives somewhere, not how many hops it took.
 */
const CHECKS = [
  { path: '/', expect: 200, what: 'site public' },
  { path: '/health', expect: 200, what: 'sante de l API' },
  { path: '/v1/contest', expect: 200, what: 'API du concours' },
  { path: '/backoffice/connexion', expect: 200, what: 'back-office' },
];

/**
 * The back office's assets have to carry the prefix too.
 *
 * A `basePath` that is set for routing but missing from the asset URLs gives a login page
 * that returns 200 and renders unstyled, with every script 404ing. The page would pass the
 * status check above and be useless, so the markup is read as well.
 */
const ASSET_PREFIX_CHECK = {
  path: '/backoffice/connexion',
  needle: '/backoffice/_next/',
  what: 'prefixe des ressources du back-office',
};

async function fetchWithTimeout(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const base = process.argv[2];
  if (!base) {
    console.error('usage: node tools/smoke-prod.mjs <base-url>');
    process.exit(2);
  }

  const origin = base.replace(/\/+$/, '');
  const failures = [];

  console.log(`  verification de ${origin}`);

  for (const check of CHECKS) {
    const url = `${origin}${check.path}`;
    let status;
    try {
      status = (await fetchWithTimeout(url)).status;
    } catch (error) {
      failures.push(`${check.what} (${check.path}) : injoignable, ${error.message}`);
      console.log(`    ECHEC  ${check.path.padEnd(26)} injoignable`);
      continue;
    }

    if (status === check.expect) {
      console.log(`    ok     ${check.path.padEnd(26)} ${String(status)}  ${check.what}`);
    } else {
      failures.push(`${check.what} (${check.path}) : ${String(status)}, attendu ${String(check.expect)}`);
      console.log(`    ECHEC  ${check.path.padEnd(26)} ${String(status)}, attendu ${String(check.expect)}`);
    }
  }

  try {
    const markup = await (await fetchWithTimeout(`${origin}${ASSET_PREFIX_CHECK.path}`)).text();
    if (markup.includes(ASSET_PREFIX_CHECK.needle)) {
      console.log(`    ok     ${'ressources'.padEnd(26)} ${ASSET_PREFIX_CHECK.needle}`);
    } else {
      failures.push(
        `${ASSET_PREFIX_CHECK.what} : "${ASSET_PREFIX_CHECK.needle}" absent du HTML servi`,
      );
      console.log(`    ECHEC  ${'ressources'.padEnd(26)} ${ASSET_PREFIX_CHECK.needle} absent`);
    }
  } catch (error) {
    failures.push(`${ASSET_PREFIX_CHECK.what} : illisible, ${error.message}`);
    console.log(`    ECHEC  ${'ressources'.padEnd(26)} illisible`);
  }

  if (failures.length > 0) {
    console.error(`\n  ${String(failures.length)} verification(s) en echec :`);
    for (const failure of failures) console.error(`    - ${failure}`);
    process.exit(1);
  }

  console.log(`\n  ${String(CHECKS.length + 1)} verifications passees`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
