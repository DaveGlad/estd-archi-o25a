'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';

import { envoyer, suivreConsentement } from '../../lib/analytics';

/**
 * Monte la mesure d'audience et suit les changements de route.
 *
 * Two effects, deliberately separate. The first follows the consent decision and is the
 * only thing that can ever load Google's script. The second sends a page view, and does
 * nothing at all until the first one has run, because `envoyer()` is silent while the tag
 * is not loaded.
 *
 * WHY A PAGE VIEW HAS TO BE SENT BY HAND.
 *
 * `gtag.js` counts one page view when it loads, on the document load. The App Router does
 * not reload the document when the visitor moves from the home page to `/participer`: it
 * swaps the tree. Left to itself the property would record one view per visit and nothing
 * after it, which looks like a site nobody browses.
 *
 * WHY `useSearchParams` FORCES A SUSPENSE BOUNDARY.
 *
 * Reading the query string opts the subtree into client-side rendering. Without the
 * boundary Next refuses to build the static pages and fails with "useSearchParams should
 * be wrapped in a suspense boundary". The query is worth the boundary here: `?next=` on
 * the sign-in page and the campaign parameters are exactly what distinguishes two views
 * of the same path.
 */
function SuiviDePage() {
  const chemin = usePathname();
  const parametres = useSearchParams();

  useEffect(() => suivreConsentement(), []);

  // Les appels a l'action sont comptes par DELEGATION, un seul ecouteur sur le document.
  //
  // L'accueil est un composant serveur. Y poser un `onClick` obligerait a le passer en
  // composant client, donc a perdre son rendu statique, pour compter un clic. Un attribut
  // `data-cta` sur l'element et `closest()` ici coutent moins, et un futur appel a
  // l'action est compte sans toucher a ce fichier.
  useEffect(() => {
    const surClic = (e: MouseEvent): void => {
      const cible = (e.target as Element | null)?.closest?.('[data-cta]');
      const emplacement = cible?.getAttribute('data-cta');
      if (emplacement) envoyer({ nom: 'appel_action', emplacement });
    };
    document.addEventListener('click', surClic, { capture: true });
    return () => { document.removeEventListener('click', surClic, { capture: true }); };
  }, []);

  useEffect(() => {
    if (!chemin) return;
    const requete = parametres?.toString();
    envoyer({ nom: 'page_view', chemin: requete ? `${chemin}?${requete}` : chemin });
  }, [chemin, parametres]);

  return null;
}

export function Analytics() {
  return (
    <Suspense fallback={null}>
      <SuiviDePage />
    </Suspense>
  );
}
