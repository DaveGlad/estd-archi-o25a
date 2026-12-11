'use client';

import { useEffect, useState } from 'react';
import { Button } from '@theetiptop-contest/ui/button';
import { Card, CardBody } from '@theetiptop-contest/ui/card';

import {
  ACCORD_TOTAL,
  EVENEMENT,
  REFUS_TOTAL,
  dateDuChoix,
  effacer,
  enregistrer,
  lire,
  type Choix,
} from '../../lib/consentement';

/**
 * The preference centre behind `/cookies`.
 *
 * It reads and writes the same record as the banner, through the same module. Before
 * this existed the page was a mock-up: `defaultChecked` boxes and three buttons with no
 * handler, so it showed a decision it never stored and never applied. A preference centre
 * that does not persist is worse than none, because the visitor leaves believing they
 * have refused.
 *
 * The page states the date the consent was collected, which is what makes "modifiable at
 * any time" verifiable rather than merely claimed, and gives an answer to an access
 * request.
 */

const CATEGORIES = [
  {
    cle: 'audience',
    nom: 'Mesure d’audience',
    texte:
      'Statistiques de fréquentation, pour comprendre quelles pages sont consultées et améliorer le parcours.',
  },
  {
    cle: 'social',
    nom: 'Réseaux sociaux et publicité',
    texte: 'Partage de contenus et mesure des campagnes publicitaires.',
  },
] as const;

export function CookiePreferences() {
  const [monte, setMonte] = useState(false);
  const [choix, setChoix] = useState<Choix>(REFUS_TOTAL);
  const [date, setDate] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const relire = () => {
    setChoix(lire() ?? REFUS_TOTAL);
    setDate(dateDuChoix());
  };

  useEffect(() => {
    setMonte(true);
    relire();
    // The banner writes the same record; a choice made there has to show up here.
    const surChangement = () => { relire(); };
    window.addEventListener(EVENEMENT, surChangement);
    return () => { window.removeEventListener(EVENEMENT, surChangement); };
  }, []);

  const appliquer = (reponse: Choix, texte: string) => {
    enregistrer(reponse);
    setChoix(reponse);
    setMessage(texte);
  };

  return (
    <>
      <ul className="max-w-3xl space-y-4">
        <li>
          <Card>
            <CardBody className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <p className="font-medium">Cookies nécessaires</p>
                <p className="mt-1 text-sm text-fg-muted">
                  Session, sécurité et préférences d’affichage. Sans eux, le site ne peut
                  pas fonctionner.
                </p>
              </div>
              <span className="text-sm text-fg-muted">Toujours actifs</span>
            </CardBody>
          </Card>
        </li>

        {CATEGORIES.map((categorie) => (
          <li key={categorie.cle}>
            <Card>
              <CardBody className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl">
                  <p className="font-medium">{categorie.nom}</p>
                  <p className="mt-1 text-sm text-fg-muted">{categorie.texte}</p>
                </div>
                <label className="flex items-center gap-2 text-sm">
                  {/* `aria-label` porte la catégorie, parce que le libellé visible ne la
                      porte pas : le nom de la catégorie est dans le paragraphe voisin,
                      hors du label. Sans cela les deux cases s'annoncent « Autoriser »,
                      « Autoriser », et rien ne dit laquelle est laquelle. Le libellé
                      visible reste contenu dans le nom accessible, ce qu'exige le
                      critère « étiquette dans le nom ». */}
                  <input
                    type="checkbox"
                    aria-label={`Autoriser : ${categorie.nom}`}
                    checked={choix[categorie.cle]}
                    // Disabled until mounted: before that the stored decision is unknown,
                    // and an enabled box showing "refused" would be a claim, not a fact.
                    disabled={!monte}
                    onChange={(e) => {
                      const actif = e.currentTarget.checked;
                      setChoix((c) => ({ ...c, [categorie.cle]: actif }));
                      setMessage(null);
                    }}
                    className="size-4 accent-[var(--color-primary)]"
                  />
                  Autoriser
                </label>
              </CardBody>
            </Card>
          </li>
        ))}
      </ul>

      <div className="mt-8 flex flex-wrap gap-3">
        <Button onClick={() => { appliquer(choix, 'Vos choix ont été enregistrés.'); }}>
          Enregistrer mes choix
        </Button>
        <Button
          variant="secondary"
          onClick={() => { appliquer(ACCORD_TOTAL, 'Toutes les catégories ont été autorisées.'); }}
        >
          Tout accepter
        </Button>
        <Button
          variant="secondary"
          onClick={() => { appliquer(REFUS_TOTAL, 'Toutes les catégories facultatives ont été refusées.'); }}
        >
          Tout refuser
        </Button>
      </div>

      {/* `aria-live`, parce que la confirmation remplace un rechargement de page : sans
          elle, un lecteur d'écran n'apprend jamais que le choix a été pris en compte. */}
      <p aria-live="polite" className="mt-4 min-h-6 text-sm text-fg-muted">
        {message}
      </p>

      {monte && date ? (
        <p className="mt-6 text-sm text-fg-muted">
          Choix enregistré le{' '}
          {new Date(date).toLocaleDateString('fr-FR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })}
          . Il expire au bout de treize mois, après quoi la question vous sera posée à
          nouveau.{' '}
          <button
            type="button"
            onClick={() => {
              effacer();
              setMessage('Votre choix a été retiré, la question vous sera posée à nouveau.');
            }}
            className="underline underline-offset-2"
          >
            Retirer mon choix
          </button>
        </p>
      ) : null}
    </>
  );
}
