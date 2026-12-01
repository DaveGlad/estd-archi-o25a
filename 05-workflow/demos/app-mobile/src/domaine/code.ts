/**
 * Ticket codes: normalisation, shape, and the check character.
 *
 * The companion application to the Thé Tip Top contest. A customer types the ten
 * characters printed on their till receipt, or points the camera at them, and the
 * application has to answer before the network does.
 *
 * Why the check character exists at all.
 *
 * The server is the authority on whether a code has been played, and it always will be.
 * But a customer standing in a shop with one bar of signal should not wait four seconds to
 * be told they mistyped a character. Validating the shape on the device turns the most
 * common failure, a typo, into an instant answer, and leaves the network for the question
 * only the server can settle.
 *
 * It also matters for the camera path. An optical reader confuses O with 0 and I with 1
 * constantly; the alphabet below excludes both, and the check character catches the rest
 * before a wrong code is sent and counted as an attempt.
 */

/**
 * Alphabet of a code, 32 characters.
 *
 * Crockford's base 32: the ten digits plus the letters, minus I, L, O and U. The first
 * three because they are read as 1, 1 and 0 by a human and by a camera alike; U because
 * removing it keeps the set clear of accidental words in French and in English.
 */
export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Nine characters of payload, one of control. */
export const LONGUEUR_CODE = 10;

/** What a code looks like once printed, in groups of five. */
const SEPARATEUR = '-';

export type ResultatValidation =
  | { valide: true; code: string }
  | { valide: false; raison: RaisonRejet };

export type RaisonRejet =
  | 'vide'
  | 'longueur'
  | 'caractere-interdit'
  | 'controle';

/**
 * Brings what the customer typed to the one form the rest of the application uses.
 *
 * Upper case, no separators, no spaces. And the two substitutions a human makes without
 * noticing: O for zero, I or L for one. They are not errors to report, they are the same
 * code written the way a person reads it, and rejecting them would mean rejecting a
 * correct ticket because of a font.
 */
export function normaliser(saisie: string): string {
  return saisie
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

/**
 * Check character, computed over the nine payload characters.
 *
 * A weighted sum modulo 32, with alternating weights, which is the part that matters: a
 * plain sum cannot tell `AB` from `BA`, and transposing two adjacent characters is the
 * second most common typing mistake after getting one wrong. Alternating the weight makes
 * the two produce different results.
 */
export function caractereDeControle(charge: string): string {
  let somme = 0;

  for (let index = 0; index < charge.length; index += 1) {
    const valeur = ALPHABET.indexOf(charge[index]);
    if (valeur < 0) throw new Error(`caractere hors alphabet : ${charge[index]}`);
    somme += valeur * (index % 2 === 0 ? 3 : 1);
  }

  return ALPHABET[somme % ALPHABET.length];
}

/** Validates a code as typed, and returns it in canonical form when it holds. */
export function valider(saisie: string): ResultatValidation {
  const code = normaliser(saisie);

  if (code.length === 0) return { valide: false, raison: 'vide' };
  if (code.length !== LONGUEUR_CODE) return { valide: false, raison: 'longueur' };

  for (const caractere of code) {
    if (!ALPHABET.includes(caractere)) {
      return { valide: false, raison: 'caractere-interdit' };
    }
  }

  const charge = code.slice(0, LONGUEUR_CODE - 1);
  const controle = code[LONGUEUR_CODE - 1];

  if (caractereDeControle(charge) !== controle) {
    return { valide: false, raison: 'controle' };
  }

  return { valide: true, code };
}

/**
 * The message shown to the customer for each rejection.
 *
 * Kept with the reasons rather than in the screen, so a new reason cannot be added without
 * a message, which is how an application ends up showing a raw identifier to a customer.
 */
export const MESSAGES: Record<RaisonRejet, string> = {
  vide: 'Saisissez le code imprime sur votre ticket.',
  longueur: `Un code compte ${String(LONGUEUR_CODE)} caracteres. Verifiez votre saisie.`,
  'caractere-interdit':
    'Ce code contient un caractere qui n\'existe pas sur les tickets. Verifiez votre saisie.',
  controle: 'Ce code est incomplet ou mal recopie. Verifiez caractere par caractere.',
};

/** Formats a code the way it is printed on the receipt, for display only. */
export function pourAffichage(code: string): string {
  const propre = normaliser(code);
  if (propre.length !== LONGUEUR_CODE) return propre;
  return `${propre.slice(0, 5)}${SEPARATEUR}${propre.slice(5)}`;
}

/**
 * Builds a valid code from a payload. Used by the seed and by the tests.
 *
 * Exported deliberately: a test that hard codes valid codes stops being a test of the
 * check character the first time the algorithm changes, because the constants were copied
 * from the old one.
 */
export function construire(charge: string): string {
  if (charge.length !== LONGUEUR_CODE - 1) {
    throw new Error(`la charge doit faire ${String(LONGUEUR_CODE - 1)} caracteres`);
  }
  return charge + caractereDeControle(charge);
}
