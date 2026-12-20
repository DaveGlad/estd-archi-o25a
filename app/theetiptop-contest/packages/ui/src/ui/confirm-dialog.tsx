'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './button';

/**
 * Boîte de confirmation, pour les actions qu'on ne veut pas déclencher par mégarde.
 *
 * WHY THE NATIVE `<dialog>` AND NOT A DIV.
 *
 * `showModal()` gives three things that a styled div does not, and each of them is a real
 * accessibility requirement rather than a nicety:
 *
 *   - focus is trapped inside the dialog, so Tab cannot wander onto the page behind it;
 *   - Escape closes it, which is what every keyboard user expects of a modal;
 *   - everything outside becomes inert, so a screen reader does not read the page under it.
 *
 * Reimplementing those by hand is where home-made modals usually fail, and the failure is
 * invisible to anyone testing with a mouse.
 *
 * `onCancel` is handled as well as `onClose`: Escape fires `cancel` first, and letting it
 * through would close the element without ever telling React, leaving the parent's state
 * saying the dialog is open when it is not.
 *
 * The dialog is rendered even when closed. Mounting it only while open would move focus
 * on mount in a way browsers handle inconsistently, and `showModal()` on a freshly mounted
 * node sometimes races the paint.
 */
export function ConfirmDialog({
  ouvert,
  titre,
  children,
  libelleConfirmer,
  libelleAnnuler = 'Annuler',
  tonConfirmer = 'primary',
  enCours = false,
  onConfirmer,
  onAnnuler,
}: {
  ouvert: boolean;
  titre: string;
  children?: ReactNode;
  libelleConfirmer: string;
  libelleAnnuler?: string;
  tonConfirmer?: 'primary' | 'danger';
  /** Désactive les deux boutons pendant que l'action s'exécute. */
  enCours?: boolean;
  onConfirmer: () => void;
  onAnnuler: () => void;
}) {
  const reference = useRef<HTMLDialogElement>(null);

  /**
   * L'identifiant du titre est unique par instance, et pas écrit en dur.
   *
   * A dialog stays mounted while closed, by design, see above. A list that renders one per
   * row therefore has as many of these in the document at once as it has rows: the
   * employee list mounts two per employee. With a fixed id, `aria-labelledby` resolves to
   * whichever one the parser saw first, so every dialog on the page announces the title of
   * the first row's.
   */
  const identifiantDuTitre = useId();

  useEffect(() => {
    const dialogue = reference.current;
    if (!dialogue) return;

    // `open` est consulté plutot que suivi dans un etat : appeler `showModal()` sur un
    // dialogue deja ouvert leve une exception, et `close()` sur un dialogue ferme ne fait
    // rien mais declenche quand meme `onClose`, donc une boucle avec le parent.
    if (ouvert && !dialogue.open) dialogue.showModal();
    if (!ouvert && dialogue.open) dialogue.close();
  }, [ouvert]);

  return (
    <dialog
      ref={reference}
      onCancel={(evenement) => {
        // Sans ca, Echap ferme l'element sans que React l'apprenne.
        evenement.preventDefault();
        if (!enCours) onAnnuler();
      }}
      onClose={() => {
        if (!enCours) onAnnuler();
      }}
      aria-labelledby={identifiantDuTitre}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-[14px] border border-border bg-surface p-0 text-fg backdrop:bg-black/50 backdrop:backdrop-blur-[2px]"
    >
      <div className="p-6">
        <h2 id={identifiantDuTitre} className="font-serif text-xl">
          {titre}
        </h2>

        {children ? <div className="mt-2.5 text-[15px] text-fg-muted">{children}</div> : null}

        {/* L'annulation d'abord dans l'ordre du DOM : c'est elle qui recoit le focus a
            l'ouverture, donc une Entree reflexe ne declenche pas l'action. L'ordre visuel
            est inverse par `flex-row-reverse`, parce que l'action attendue se lit a droite. */}
        <div className="mt-7 flex flex-row-reverse gap-3">
          <Button variant={tonConfirmer} onClick={onConfirmer} disabled={enCours}>
            {libelleConfirmer}
          </Button>
          <Button variant="secondary" onClick={onAnnuler} disabled={enCours}>
            {libelleAnnuler}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
