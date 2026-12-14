/**
 * Smoke test of the DEPLOYED site.
 *
 *     node scripts/fumee-dev.mjs http://127.0.0.1:3300 <commit attendu>
 *
 * Four assertions against the running container, not against `dist`. They are the
 * difference between "the files were built" and "the site is serving", and the second is
 * the only one a client ever experiences. Each of the four can be broken by the Nginx
 * configuration alone, with every earlier stage still green.
 *
 * It must run inside a container started with `--network host`, because the address above
 * is the HOST's loopback and a Jenkins agent is itself a container with a loopback of its
 * own. The first version ran `curl` directly in the agent, reached nothing, and reported a
 * deployment failure that had in fact succeeded.
 *
 * Node rather than curl, deliberately. `furious-ducks/node-ci:1` is the image already on
 * the host and it carries no curl, which the second version discovered as
 * `sh: curl: not found` two stages after the site was correctly online. `fetch` is built
 * into the runtime this agency runs everywhere.
 */

const [base, attendu] = process.argv.slice(2);

if (!base) {
  console.error('usage: node scripts/fumee-dev.mjs <url de base> [commit attendu]');
  process.exit(2);
}

const TIMEOUT_MS = 10_000;

/** Fetches once, with a ceiling, and never throws. */
async function visiter(chemin, options = {}) {
  const controleur = new AbortController();
  const minuteur = setTimeout(() => controleur.abort(), TIMEOUT_MS);
  try {
    const reponse = await fetch(`${base}${chemin}`, {
      signal: controleur.signal,
      redirect: 'manual',
      ...options,
    });
    return { statut: reponse.status, entetes: reponse.headers, corps: await reponse.text() };
  } catch (erreur) {
    return { statut: 0, entetes: new Headers(), corps: '', erreur: erreur.message };
  } finally {
    clearTimeout(minuteur);
  }
}

let echecs = 0;

function verifier(intitule, condition, detail = '') {
  if (condition) {
    console.log(`  ok      ${intitule}`);
  } else {
    console.error(`  ECHEC   ${intitule}${detail ? ` : ${detail}` : ''}`);
    echecs += 1;
  }
}

console.log(`Test de fumee sur ${base}`);

// 1. The site answers at all.
const accueil = await visiter('/');
verifier('la page d\'accueil repond 200', accueil.statut === 200, String(accueil.statut || accueil.erreur));

// 2. Clean URLs, served by try_files without the extension. This is configuration, not
//    content: it works in `dist` and breaks in the container if try_files is wrong.
const propre = await visiter('/mentions-legales');
verifier('une URL sans extension est servie', propre.statut === 200, String(propre.statut));

// 3. A missing page gets OUR document, not Nginx's, which announces the version it runs.
const absente = await visiter('/page-qui-nexiste-pas');
verifier(
  'une page absente rend le 404 du site',
  absente.statut === 404 && absente.corps.includes('existe pas'),
  `statut ${absente.statut}`,
);

// 4. The security headers travel with every response, or someone edited the configuration
//    and nothing noticed.
const csp = accueil.entetes.get('content-security-policy');
verifier('l\'en-tete Content-Security-Policy est present', Boolean(csp));
verifier('l\'en-tete X-Frame-Options vaut DENY', accueil.entetes.get('x-frame-options') === 'DENY');

// 5. The build identity. What is online is what was just built, and not a container left
//    over from a previous deployment that happened to still be healthy.
if (attendu) {
  const servi = accueil.entetes.get('x-build-commit');
  verifier(`le commit en ligne est ${attendu}`, servi === attendu, `recu ${servi ?? 'rien'}`);
}

if (echecs > 0) {
  console.error(`\n${echecs} verification(s) en echec sur le site deploye.`);
  process.exit(1);
}
console.log('\nLe site deploye repond correctement.');
