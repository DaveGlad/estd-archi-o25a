/*
 * Smoke test of the shipped bundle.
 *
 *     node scripts/fumee.ts
 *
 * Run by the pipeline after the unit tests, and it checks something they cannot: that the
 * modules load and work together when imported the way the application imports them,
 * rather than the way the test runner does.
 *
 * It is a short list on purpose. A smoke test that grows into a second test suite stops
 * being read, and the thing it exists to catch is coarse: a module that no longer imports,
 * a table that no longer sums, a queue that no longer accepts a code.
 */

import { construire, pourAffichage, valider } from '../src/domaine/code.ts';
import { GAINS, partsCoherentes, phraseDesChances } from '../src/domaine/gains.ts';
import { FileDAttente } from '../src/domaine/file-attente.ts';

let echecs = 0;

function verifier(intitule: string, condition: boolean): void {
  if (condition) {
    console.log(`  ok      ${intitule}`);
  } else {
    console.error(`  ECHEC   ${intitule}`);
    echecs += 1;
  }
}

console.log('Test de fumee du domaine');

const code = construire('7H2K94NQP');
verifier(`un code construit est valide : ${pourAffichage(code)}`, valider(code).valide);
verifier('un code altere est refuse', !valider(`Z${code.slice(1)}`).valide);

verifier('la table des gains somme a cent pour cent', partsCoherentes());
verifier('les cinq niveaux ont une phrase de chances', GAINS.every((gain) => phraseDesChances(gain.niveau).length > 20));

const file = new FileDAttente({
  envoyer: () => Promise.resolve({ issue: 'accepte' as const }),
  maintenant: () => 0,
});
verifier('la file accepte un code', file.ajouter(code).nouveau);
verifier('la file refuse le meme code deux fois', !file.ajouter(code).nouveau);

if (echecs > 0) {
  console.error(`\n${String(echecs)} verification(s) en echec.`);
  process.exit(1);
}
console.log('\nLe domaine se charge et repond.');
