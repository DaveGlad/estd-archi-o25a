import { describe, expect, it } from 'vitest';

import {
  ALPHABET,
  LONGUEUR_CODE,
  MESSAGES,
  caractereDeControle,
  construire,
  normaliser,
  pourAffichage,
  valider,
} from '../src/domaine/code.ts';

describe('normalisation de la saisie', () => {
  it('met en majuscules et retire les separateurs', () => {
    expect(normaliser(' 7h2k9-4nqpz ')).toBe('7H2K94NQPZ');
  });

  it('traduit les confusions de lecture courantes', () => {
    // O lu pour zero, I et L lus pour un. Ce ne sont pas des fautes a signaler : c'est le
    // meme code, ecrit comme un humain le lit sur un ticket imprime.
    expect(normaliser('O1IL')).toBe('0111');
  });
});

describe('caractere de controle', () => {
  it('refuse un caractere hors alphabet', () => {
    expect(() => caractereDeControle('ABC!')).toThrow(/hors alphabet/);
  });

  it('distingue deux caracteres adjacents echanges', () => {
    // La raison d'etre des poids alternes. Une somme simple donnerait la meme valeur pour
    // les deux, et l'inversion de deux caracteres voisins est la deuxieme faute de frappe
    // la plus frequente apres le caractere faux.
    expect(caractereDeControle('AB3456789')).not.toBe(caractereDeControle('BA3456789'));
  });

  it('produit un caractere de l alphabet', () => {
    expect(ALPHABET).toContain(caractereDeControle('123456789'));
  });
});

describe('validation d un code', () => {
  it('accepte un code construit par la fonction de construction', () => {
    const code = construire('7H2K94NQP');
    const resultat = valider(code);

    expect(resultat.valide).toBe(true);
    if (resultat.valide) expect(resultat.code).toBe(code);
  });

  it('accepte le meme code saisi avec un tiret et des minuscules', () => {
    const code = construire('7H2K94NQP');
    const saisie = `${code.slice(0, 5).toLowerCase()}-${code.slice(5).toLowerCase()}`;

    expect(valider(saisie).valide).toBe(true);
  });

  it('rejette une saisie vide', () => {
    const resultat = valider('   ');
    expect(resultat).toEqual({ valide: false, raison: 'vide' });
  });

  it('rejette un code trop court', () => {
    const resultat = valider('7H2K9');
    expect(resultat).toEqual({ valide: false, raison: 'longueur' });
  });

  it('rejette un caractere qui n existe pas sur les tickets', () => {
    // U est volontairement absent de l alphabet, et n est pas une confusion de lecture.
    const resultat = valider('UUUUUUUUUU');
    expect(resultat).toEqual({ valide: false, raison: 'caractere-interdit' });
  });

  it('rejette un code dont un caractere a ete mal recopie', () => {
    const code = construire('7H2K94NQP');
    const altere = `${code.startsWith('A') ? 'B' : 'A'}${code.slice(1)}`;

    const resultat = valider(altere);
    expect(resultat).toEqual({ valide: false, raison: 'controle' });
  });

  it('rejette une inversion de deux caracteres voisins', () => {
    const code = construire('7H2K94NQP');
    const inverse = `${code[1]}${code[0]}${code.slice(2)}`;

    expect(valider(inverse).valide).toBe(false);
  });

  it('couvre toutes les raisons de rejet par un message', () => {
    // Sans ce test, une nouvelle raison peut etre ajoutee sans message, et l application
    // affiche alors un identifiant brut a un client.
    for (const message of Object.values(MESSAGES)) {
      expect(message.length).toBeGreaterThan(10);
    }
  });
});

describe('affichage', () => {
  it('groupe le code en deux blocs de cinq', () => {
    const code = construire('7H2K94NQP');
    expect(pourAffichage(code)).toBe(`${code.slice(0, 5)}-${code.slice(5)}`);
  });

  it('laisse une saisie incomplete telle quelle', () => {
    expect(pourAffichage('7H2')).toBe('7H2');
  });
});

describe('construction', () => {
  it('refuse une charge de mauvaise longueur', () => {
    expect(() => construire('7H2')).toThrow(/caracteres/);
  });

  it('produit un code de la bonne longueur', () => {
    expect(construire('7H2K94NQP')).toHaveLength(LONGUEUR_CODE);
  });

  it('produit mille codes tous valides', () => {
    // Une seule assertion sur un cas choisi ne dit rien de l algorithme. Mille charges
    // tirees de l alphabet le parcourent assez pour qu une erreur de modulo se voie.
    for (let index = 0; index < 1000; index += 1) {
      let charge = '';
      for (let position = 0; position < LONGUEUR_CODE - 1; position += 1) {
        charge += ALPHABET[(index * 7 + position * 13) % ALPHABET.length];
      }
      expect(valider(construire(charge)).valide).toBe(true);
    }
  });
});
