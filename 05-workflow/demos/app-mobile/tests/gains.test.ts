import { describe, expect, it } from 'vitest';

import {
  GAINS,
  gainDe,
  partsCoherentes,
  phraseDesChances,
  valeurTotaleDuLot,
} from '../src/domaine/gains.ts';

describe('table des gains', () => {
  it('somme exactement a cent pour cent', () => {
    // L invariant qui compte. Une table qui somme a 99 afficherait des chances fausses sur
    // tous les ecrans, et rien d autre dans l application ne s en apercevrait.
    expect(partsCoherentes()).toBe(true);
  });

  it('reproduit la repartition deposee chez l huissier', () => {
    expect(GAINS.map((gain) => gain.part)).toEqual([60, 20, 10, 6, 4]);
  });

  it('declare un mode de retrait pour chaque niveau', () => {
    for (const gain of GAINS) {
      expect(['boutique', 'livraison']).toContain(gain.retrait);
    }
  });

  it('n a pas deux fois le meme niveau', () => {
    const niveaux = new Set(GAINS.map((gain) => gain.niveau));
    expect(niveaux.size).toBe(GAINS.length);
  });
});

describe('lecture par niveau', () => {
  it('rend le gain demande', () => {
    expect(gainDe('coffret-69').valeur).toBe(69);
  });

  it('echoue bruyamment sur un niveau inconnu', () => {
    // Le jour ou le serveur ajoute un sixieme lot, une version non mise a jour doit le
    // dire plutot que d afficher une carte vide.
    // @ts-expect-error niveau volontairement hors du type
    expect(() => gainDe('coffret-99')).toThrow(/inconnu/);
  });
});

describe('phrase des chances', () => {
  it('se construit a partir de la table et non d un texte saisi', () => {
    expect(phraseDesChances('infuseur')).toContain('60 %');
    expect(phraseDesChances('infuseur')).toContain('600 tickets sur 1000');
  });

  it('couvre les cinq niveaux', () => {
    for (const gain of GAINS) {
      expect(phraseDesChances(gain.niveau)).toContain(gain.libelle);
    }
  });
});

describe('valeur du lot', () => {
  it('se calcule sur le nombre de codes du concours', () => {
    // 500 000 codes, la repartition deposee, les valeurs de vente au detail.
    const attendu =
      300_000 * 9 + 100_000 * 14 + 50_000 * 18 + 30_000 * 39 + 20_000 * 69;

    expect(valeurTotaleDuLot(500_000)).toBe(attendu);
  });

  it('rend zero pour un lot vide', () => {
    expect(valeurTotaleDuLot(0)).toBe(0);
  });
});
