/**
 * The prize table, and what the application is allowed to say about it.
 *
 * The distribution is the one filed with the bailiff: 60, 20, 10, 6 and 4 per cent of the
 * 500 000 codes. It is reproduced here for ONE purpose, displaying the odds honestly in
 * the rules screen, and for no other.
 *
 * The labels and the values are copied from `packages/shared/src/lib/contest-rules.ts` in
 * the client's monorepo, which is the reference. The first version of this file carried
 * invented values, 9, 14 and 18 euros, which looked plausible and were simply wrong: the
 * contest declares 12, 18 and 24. A companion application that announces a different
 * prize value from the site is a companion application that creates a dispute at the
 * counter, and nothing in it would have caught the difference.
 *
 * What this file deliberately does NOT do: decide what a code won. That answer comes from
 * the server and only from the server. A client that computed its own result could be
 * made to show any prize at all by anyone willing to read the bundle, and a contest whose
 * outcome is decided on the customer's phone is not a contest.
 */

export type NiveauGain = 'infuseur' | 'the-detox' | 'the-signature' | 'coffret-39' | 'coffret-69';

export interface Gain {
  readonly niveau: NiveauGain;
  readonly libelle: string;
  /** Share of the pool, in per cent. Filed with the bailiff, not a marketing figure. */
  readonly part: number;
  /** Retail value in euros, for the declaration the rules require. */
  readonly valeur: number;
  /** Whether it is handed over in a shop or shipped. Changes what the screen must say. */
  readonly retrait: 'boutique' | 'livraison';
}

export const GAINS: readonly Gain[] = [
  {
    niveau: 'infuseur',
    libelle: 'Un infuseur à thé',
    part: 60,
    valeur: 12,
    retrait: 'boutique',
  },
  {
    niveau: 'the-detox',
    libelle: 'Une boîte de 100 g de thé détox ou d’infusion',
    part: 20,
    valeur: 18,
    retrait: 'boutique',
  },
  {
    niveau: 'the-signature',
    libelle: 'Une boîte de 100 g de thé signature',
    part: 10,
    valeur: 24,
    retrait: 'boutique',
  },
  {
    niveau: 'coffret-39',
    libelle: 'Un coffret découverte à 39 €',
    part: 6,
    valeur: 39,
    retrait: 'livraison',
  },
  {
    niveau: 'coffret-69',
    libelle: 'Un coffret découverte à 69 €',
    part: 4,
    valeur: 69,
    retrait: 'livraison',
  },
] as const;

/**
 * The grand prize, drawn at closing and attached to no code.
 *
 * Kept apart from the table above rather than added as a sixth entry, because it does not
 * belong to the same thing: the five levels divide 500 000 codes between them and sum to
 * 100 %, while this one is drawn once among all participants. Putting it in the array
 * would break the only invariant the table has.
 */
export const GROS_LOT = {
  libelle: 'Une année de thé',
  valeur: 360,
  description:
    'Tiré au sort parmi tous les participants à la clôture du jeu, sous le contrôle de notre huissier.',
} as const;

/** Index by level, so a screen never searches the array by hand. */
const PAR_NIVEAU = new Map(GAINS.map((gain) => [gain.niveau, gain]));

export function gainDe(niveau: NiveauGain): Gain {
  const gain = PAR_NIVEAU.get(niveau);
  // An unknown level means the server sent something this version of the application does
  // not know about, which happens the day a sixth prize is added and someone has not
  // updated. Failing loudly here is better than rendering an empty card.
  if (!gain) throw new Error(`niveau de gain inconnu : ${niveau}`);
  return gain;
}

/**
 * The sentence shown under the odds, built from the table rather than typed.
 *
 * Typed, it would have to be corrected in five places the day a share moves, and the
 * figure in the application would disagree with the one filed. Built, it cannot.
 */
export function phraseDesChances(niveau: NiveauGain): string {
  const gain = gainDe(niveau);
  const surMille = Math.round(gain.part * 10);
  return `${gain.libelle}, ${String(gain.part)} % des codes, soit ${String(surMille)} tickets sur 1000.`;
}

/**
 * Guards the one invariant that matters: the shares add up to the whole pool.
 *
 * Called by a test, and by the application at start up in development. A table that sums
 * to 99 would show odds that are quietly wrong on every screen, and nothing else in the
 * application would notice.
 */
export function partsCoherentes(): boolean {
  const total = GAINS.reduce((somme, gain) => somme + gain.part, 0);
  return total === 100;
}

/** Total retail value of the pool, which the rules require the organiser to declare. */
export function valeurTotaleDuLot(nombreDeCodes: number): number {
  return GAINS.reduce(
    (somme, gain) => somme + Math.round((nombreDeCodes * gain.part) / 100) * gain.valeur,
    0,
  );
}
