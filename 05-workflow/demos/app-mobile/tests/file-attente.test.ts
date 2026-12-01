import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type Dependances,
  FileDAttente,
  type Reponse,
  TENTATIVES_MAX,
} from '../src/domaine/file-attente.ts';

/**
 * A controllable clock and a controllable network.
 *
 * Injected rather than mocked at module level: the back off multiplies a delay by two up
 * to eight times, and a test that waited for the real delays would take ten minutes and be
 * deleted by the first person in a hurry.
 */
function harnais(reponses: Reponse[] | ((code: string) => Reponse)) {
  let horloge = 1_000_000;
  const envoyes: string[] = [];
  let index = 0;

  const deps: Dependances = {
    maintenant: () => horloge,
    // Resolu plutot que declare `async` : la fonction ne contient aucun `await`, et un
    // `async` sans attente rend un test lent a lire sur une promesse qui est deja la.
    envoyer: vi.fn((code: string) => {
      envoyes.push(code);
      if (typeof reponses === 'function') return Promise.resolve(reponses(code));
      return Promise.resolve(reponses[Math.min(index++, reponses.length - 1)]);
    }),
  };

  return {
    deps,
    envoyes,
    avancer: (ms: number) => {
      horloge += ms;
    },
  };
}

describe('mise en file', () => {
  it('accepte un code une seule fois', () => {
    const { deps } = harnais([{ issue: 'accepte' }]);
    const file = new FileDAttente(deps);

    expect(file.ajouter('7H2K94NQPZ').nouveau).toBe(true);
    expect(file.ajouter('7H2K94NQPZ').nouveau).toBe(false);
    expect(file.tout()).toHaveLength(1);
  });

  it('rend la file dans l ordre d arrivee', () => {
    const { deps, avancer } = harnais([{ issue: 'accepte' }]);
    const file = new FileDAttente(deps);

    file.ajouter('PREMIER000');
    avancer(50);
    file.ajouter('SECOND0000');

    expect(file.tout().map((entree) => entree.code)).toEqual(['PREMIER000', 'SECOND0000']);
  });
});

describe('envoi', () => {
  it('vide la file quand le reseau repond', async () => {
    const { deps } = harnais(() => ({ issue: 'accepte' }));
    const file = new FileDAttente(deps);

    file.ajouter('AAAAAAAAAA');
    file.ajouter('BBBBBBBBBB');

    const bilan = await file.vider();

    expect(bilan).toEqual({ envoyes: 2, refuses: 0, reportes: 0 });
    expect(file.enAttente()).toHaveLength(0);
  });

  it('ne rejoue jamais un code refuse par le serveur', async () => {
    const { deps, envoyes } = harnais(() => ({ issue: 'refuse', motif: 'code deja joue' }));
    const file = new FileDAttente(deps);

    file.ajouter('AAAAAAAAAA');

    await file.vider();
    await file.vider();
    await file.vider();

    // Une seule tentative, parce que la reponse est definitive. Rejouer indefiniment un
    // refus est la facon dont une file cesse de se vider.
    expect(envoyes).toHaveLength(1);
    expect(file.tout()[0].etat).toBe('refuse');
    expect(file.tout()[0].motifDeRefus).toBe('code deja joue');
  });

  it('s arrete au premier echec reseau au lieu de bruler les tentatives des suivants', async () => {
    const { deps, envoyes } = harnais(() => ({ issue: 'reseau' }));
    const file = new FileDAttente(deps);

    file.ajouter('AAAAAAAAAA');
    file.ajouter('BBBBBBBBBB');
    file.ajouter('CCCCCCCCCC');

    const bilan = await file.vider();

    expect(bilan.reportes).toBe(1);
    expect(envoyes).toEqual(['AAAAAAAAAA']);
    // Les deux suivants gardent leur compteur intact : la connexion est tombee, ce n est
    // pas leur echec.
    expect(file.tout()[1].tentatives).toBe(0);
    expect(file.tout()[2].tentatives).toBe(0);
  });
});

describe('temporisation', () => {
  it('double le delai entre deux tentatives', async () => {
    const { deps, avancer } = harnais(() => ({ issue: 'reseau' }));
    const file = new FileDAttente(deps);

    const { entree } = file.ajouter('AAAAAAAAAA');

    await file.envoyerUne(entree);
    const premierDelai = entree.prochainEssaiA - deps.maintenant();

    avancer(premierDelai);
    await file.envoyerUne(entree);
    const deuxiemeDelai = entree.prochainEssaiA - deps.maintenant();

    expect(deuxiemeDelai).toBe(premierDelai * 2);
  });

  it('plafonne le delai', async () => {
    const { deps, avancer } = harnais(() => ({ issue: 'reseau' }));
    const file = new FileDAttente(deps);
    const { entree } = file.ajouter('AAAAAAAAAA');

    for (let essai = 0; essai < TENTATIVES_MAX; essai += 1) {
      await file.envoyerUne(entree);
      avancer(entree.prochainEssaiA - deps.maintenant());
    }

    // Cinq minutes. Sans plafond, la huitieme tentative attendrait plus de quatre heures.
    expect(entree.prochainEssaiA - deps.maintenant()).toBeLessThanOrEqual(5 * 60_000);
  });

  it('ne represente pas une entree avant son echeance', async () => {
    const { deps } = harnais(() => ({ issue: 'reseau' }));
    const file = new FileDAttente(deps);

    const { entree } = file.ajouter('AAAAAAAAAA');
    await file.envoyerUne(entree);

    expect(file.enAttente()).toHaveLength(0);
  });

  it('cesse de reessayer au bout du nombre maximal de tentatives', async () => {
    const { deps, avancer } = harnais(() => ({ issue: 'reseau' }));
    const file = new FileDAttente(deps);
    const { entree } = file.ajouter('AAAAAAAAAA');

    for (let essai = 0; essai < TENTATIVES_MAX; essai += 1) {
      await file.envoyerUne(entree);
      avancer(entree.prochainEssaiA - deps.maintenant());
    }

    expect(file.enAttente()).toHaveLength(0);
    expect(file.bloquees()).toHaveLength(1);
  });
});

describe('persistance', () => {
  let file: FileDAttente;

  beforeEach(() => {
    const { deps } = harnais(() => ({ issue: 'accepte' }));
    file = new FileDAttente(deps);
  });

  it('remet en attente une entree interrompue en plein envoi', () => {
    const { deps } = harnais(() => ({ issue: 'accepte' }));
    const sauvegarde = [
      {
        code: 'AAAAAAAAAA',
        ajouteA: 1,
        etat: 'envoi' as const,
        tentatives: 1,
        prochainEssaiA: 1,
      },
    ];

    const restauree = FileDAttente.restaurer(deps, sauvegarde);

    // L application a ete tuee pendant l envoi. Le code n est peut etre jamais parti, ou
    // il est parti et la reponse est perdue. Dans les deux cas il retourne en file, et
    // c est l index unique du serveur qui tranche le doublon.
    expect(restauree.tout()[0].etat).toBe('en-attente');
  });

  it('conserve un refus a travers une sauvegarde', () => {
    const { deps } = harnais(() => ({ issue: 'accepte' }));
    const restauree = FileDAttente.restaurer(deps, [
      {
        code: 'AAAAAAAAAA',
        ajouteA: 1,
        etat: 'refuse' as const,
        tentatives: 1,
        motifDeRefus: 'code deja joue',
        prochainEssaiA: 1,
      },
    ]);

    expect(restauree.tout()[0].etat).toBe('refuse');
    expect(restauree.enAttente()).toHaveLength(0);
  });

  it('purge ce qui est envoye et garde le reste', async () => {
    file.ajouter('AAAAAAAAAA');
    file.ajouter('BBBBBBBBBB');
    await file.vider();

    expect(file.purger()).toBe(2);
    expect(file.tout()).toHaveLength(0);
  });

  it('survit a un aller retour de serialisation', async () => {
    const { deps } = harnais(() => ({ issue: 'reseau' }));
    const original = new FileDAttente(deps);
    original.ajouter('AAAAAAAAAA');
    await original.vider();

    const restauree = FileDAttente.restaurer(deps, original.serialiser());

    expect(restauree.tout()).toEqual(original.tout());
  });
});
