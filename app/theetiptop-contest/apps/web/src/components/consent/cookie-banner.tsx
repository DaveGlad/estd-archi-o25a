'use client';

import { useCallback, useEffect, useId, useState } from 'react';
import Link from 'next/link';
import { Button } from '@theetiptop-contest/ui/button';

import {
  ACCORD_TOTAL,
  EVENEMENT,
  REFUS_TOTAL,
  enregistrer,
  lire,
  type Choix,
} from '../../lib/consentement';

/**
 * The consent notice.
 *
 * Shown when `lire()` has no decision to honour, which includes a decision older than
 * thirteen months. Everything about when to show it lives in `lib/consentement.ts`; this
 * file only presents the question.
 *
 * REFUSING AND ACCEPTING ARE THE SAME GESTURE, and that is the part a jury will check.
 * The CNIL requires refusal to be as easy as acceptance, which in practice means: same
 * number of clicks, same place, comparable prominence. "Tout refuser" is therefore a
 * button beside "Tout accepter", not a link, not a line inside a settings panel, and not
 * styled as the discreet option.
 *
 * THERE IS NO CLOSE BUTTON, deliberately. A cross that hides the banner without storing
 * anything teaches the visitor that ignoring the question makes it go away, and on the
 * next page it is back. Worse, a cross is often read by the person clicking it as
 * agreement, which it must never be. Refusing is one click and it is right there.
 *
 * MOUNTED AT THE TOP OF THE BODY, rendered fixed at the bottom. Its position in the
 * document is not its position on screen: placed last, a keyboard user would have to tab
 * through the whole page to reach it. Placed first, it is the second stop after the skip
 * link, which is what a question blocking nothing but asking for a decision should be.
 */
export function CookieBanner() {
  // Not rendered until mounted. The server cannot know what is in localStorage, so
  // rendering the banner on the server would either flash it for someone who already
  // answered, or desynchronise the markup and trip a hydration warning.
  const [monte, setMonte] = useState(false);
  const [visible, setVisible] = useState(false);
  const [detaille, setDetaille] = useState(false);
  const [choix, setChoix] = useState<Choix>(REFUS_TOTAL);
  const titreId = useId();

  useEffect(() => {
    setMonte(true);
    setVisible(lire() === null);

    // The preference page can clear the decision; the banner has to come back without a
    // reload when it does.
    const surChangement = (evenement: Event) => {
      const detail = (evenement as CustomEvent<Choix | null>).detail;
      setVisible(detail === null);
      if (detail === null) {
        setDetaille(false);
        setChoix(REFUS_TOTAL);
      }
    };
    window.addEventListener(EVENEMENT, surChangement);
    return () => { window.removeEventListener(EVENEMENT, surChangement); };
  }, []);

  const repondre = useCallback((reponse: Choix) => {
    enregistrer(reponse);
    setVisible(false);
  }, []);

  // Escape folds the detail panel back. It does NOT answer the question: dismissing a
  // consent request by keyboard must not be recorded as a decision either way.
  useEffect(() => {
    if (!detaille) return;
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') setDetaille(false); };
    window.addEventListener('keydown', surTouche);
    return () => { window.removeEventListener('keydown', surTouche); };
  }, [detaille]);

  if (!monte || !visible) return null;

  return (
    <section
      role="dialog"
      aria-modal="false"
      aria-labelledby={titreId}
      className="bandeau-consentement fixed inset-x-0 bottom-0 z-50 px-4 pb-4 sm:px-6 sm:pb-6"
    >
      <div className="mx-auto max-w-5xl overflow-hidden rounded-3xl border border-border/70 bg-surface-raised/85 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.35)] backdrop-blur-xl">
        {/* Le filet de marque. Décoratif, donc masqué aux lecteurs d'écran : il porte
            l'identité, pas de l'information. */}
        <div
          aria-hidden
          className="h-1 bg-gradient-to-r from-[var(--color-primary)] via-[var(--color-accent)] to-[var(--color-primary)]"
        />

        <div className="p-5 sm:p-7">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
            <div className="max-w-2xl">
              <h2 id={titreId} className="font-serif text-lg">
                Nous respectons votre choix
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">
                Les cookies nécessaires au fonctionnement du site sont toujours actifs. Pour
                la mesure d’audience et les réseaux sociaux, c’est vous qui décidez. Votre
                choix est modifiable à tout moment depuis la{' '}
                <Link href="/cookies" className="underline underline-offset-2">
                  page de gestion des cookies
                </Link>
                .
              </p>
            </div>

            {/* Les deux décisions, côte à côte et de même traitement.
                La CNIL exige que refuser soit aussi simple qu'accepter : même rangée,
                même taille, même style. « Personnaliser » est en retrait plus bas, parce
                que ce n'est pas une décision mais un détour vers le détail. */}
            <div className="flex w-full shrink-0 flex-col gap-2 sm:flex-row lg:w-auto">
              <Button onClick={() => { repondre(REFUS_TOTAL); }} className="sm:min-w-40">
                Tout refuser
              </Button>
              <Button onClick={() => { repondre(ACCORD_TOTAL); }} className="sm:min-w-40">
                Tout accepter
              </Button>
            </div>
          </div>

          {detaille ? (
            <fieldset className="mt-5 space-y-3 border-t border-border pt-5">
              <legend className="sr-only">Catégories de cookies</legend>

              <p className="flex items-start gap-3 text-sm">
                <span aria-hidden className="mt-0.5 shrink-0 text-fg-muted">✓</span>
                <span>
                  <span className="font-medium">Cookies nécessaires</span>
                  <span className="block text-fg-muted">
                    Session, sécurité et préférences d’affichage. Toujours actifs, sans eux le
                    site ne fonctionne pas.
                  </span>
                </span>
              </p>

              <Interrupteur
                nom="Mesure d’audience"
                description="Statistiques de fréquentation, pour comprendre quelles pages sont consultées."
                actif={choix.audience}
                surChangement={(actif) => { setChoix((c) => ({ ...c, audience: actif })); }}
              />
              <Interrupteur
                nom="Réseaux sociaux et publicité"
                description="Partage de contenus et mesure des campagnes."
                actif={choix.social}
                surChangement={(actif) => { setChoix((c) => ({ ...c, social: actif })); }}
              />
            </fieldset>
          ) : null}

          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
            <button
              type="button"
              onClick={() => { setDetaille((ouvert) => !ouvert); }}
              aria-expanded={detaille}
              className="text-sm text-fg-muted underline underline-offset-4 transition-colors hover:text-fg"
            >
              {detaille ? 'Masquer le détail' : 'Personnaliser mes choix'}
            </button>

            {detaille ? (
              <Button variant="secondary" onClick={() => { repondre(choix); }}>
                Enregistrer mes choix
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}

function Interrupteur({
  nom,
  description,
  actif,
  surChangement,
}: {
  nom: string;
  description: string;
  actif: boolean;
  surChangement: (actif: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-3 text-sm">
      {/* Une vraie case à cocher, pas un `div` déguisé en interrupteur : le clavier, les
          lecteurs d'écran et le clic sur le libellé fonctionnent sans qu'on les
          réimplémente. Jamais pré-cochée, ce que le consentement exige. */}
      <input
        type="checkbox"
        checked={actif}
        onChange={(e) => { surChangement(e.currentTarget.checked); }}
        className="mt-0.5 size-4 shrink-0 accent-[var(--color-primary)]"
      />
      <span>
        <span className="font-medium">{nom}</span>
        <span className="block text-fg-muted">{description}</span>
      </span>
    </label>
  );
}
