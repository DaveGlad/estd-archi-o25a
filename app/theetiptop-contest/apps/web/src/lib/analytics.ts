'use client';

import { EVENEMENT, categorieAutorisee, type Choix } from './consentement';

/**
 * Google Analytics 4, chargé par le consentement et par rien d'autre.
 *
 * WHY THE TAG IS NOT IN THE `<head>`.
 *
 * The usual installation puts `gtag.js` in the document head, where it runs on the first
 * paint of every page. That is a measurement cookie written before the visitor has been
 * asked anything, and the CNIL is explicit: no `_ga` cookie before an explicit agreement.
 * A banner that appears while the tag is already counting is decoration.
 *
 * So the script is not in the markup at all. It is appended by `activer()` below, and
 * `activer()` only runs when `categorieAutorisee('audience')` is true. A visitor who
 * refuses, or who never answers, downloads nothing from Google and is written nothing.
 *
 * WHY CONSENT MODE IS SET ANYWAY.
 *
 * `gtag('consent', 'default', …)` is sent before `config`, with everything denied. It
 * costs one line and it covers the case this file cannot: a tag loaded by something else
 * later, or a future integration that forgets. Denied-by-default inside the tag is a
 * second lock behind the first one.
 *
 * WHY THERE IS NO `desactiver()`.
 *
 * Once `gtag.js` is in the page it cannot be unloaded. Withdrawing consent therefore sets
 * `analytics_storage: 'denied'`, which stops the collection, and the cookies are cleared
 * below. The honest fix for the rest is a reload, which the preference page triggers.
 */

/** Measurement ID. Absent in development and in the test environments, deliberately. */
const MESURE = process.env['NEXT_PUBLIC_GA_MEASUREMENT_ID'];

/** The four events the cahier des charges, partie D, commits to. */
export type Evenement =
  | { nom: 'page_view'; chemin: string }
  | { nom: 'inscription' }
  | { nom: 'appel_action'; emplacement: string }
  | { nom: 'participation'; lot: string };

type Gtag = (...args: unknown[]) => void;

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

let charge = false;

/** `gtag` queues into `dataLayer`, so calls made before the script lands are not lost. */
function gtag(...args: unknown[]): void {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer ?? [];
  window.dataLayer.push(args);
}

/**
 * Appends `gtag.js`. Idempotent: a second call does nothing.
 *
 * `async` rather than `defer`: nothing on the page waits for analytics, and a measurement
 * script has no business delaying the first paint of a page a visitor asked for.
 */
function activer(): void {
  if (charge || !MESURE || typeof document === 'undefined') return;
  charge = true;

  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MESURE}`;
  document.head.appendChild(script);

  gtag('js', new Date());
  // `send_page_view: false`: the App Router changes route without a document load, so the
  // automatic page view would fire once and then never again. `suivrePage()` sends them.
  gtag('config', MESURE, { send_page_view: false, anonymize_ip: true });
  gtag('consent', 'update', { analytics_storage: 'granted' });
}

/**
 * Stops collection and removes what was written.
 *
 * The `_ga` cookies are set on the registrable domain, so they are cleared on the parent
 * domain as well as on the host. Deleting only the host-scoped one leaves the visitor
 * tracked by the one they actually have.
 */
function desactiver(): void {
  if (typeof document === 'undefined') return;
  if (charge) gtag('consent', 'update', { analytics_storage: 'denied' });

  const hote = window.location.hostname;
  const parent = hote.split('.').slice(-2).join('.');
  for (const nom of document.cookie.split(';').map((c) => c.split('=')[0]?.trim())) {
    if (!nom || !(nom === '_ga' || nom.startsWith('_ga_') || nom === '_gid')) continue;
    for (const domaine of [hote, `.${parent}`]) {
      document.cookie = `${nom}=; Max-Age=0; path=/; domain=${domaine}`;
    }
    document.cookie = `${nom}=; Max-Age=0; path=/`;
  }
}

/** Applies a decision. Called at mount and on every change of mind. */
export function appliquer(choix?: Choix | null): void {
  const autorise = choix ? choix.audience : categorieAutorisee('audience');
  if (autorise) activer();
  else desactiver();
}

/** Starts listening. Returns the function that stops it. */
export function suivreConsentement(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  appliquer();
  const surChangement = (e: Event): void => {
    appliquer((e as CustomEvent<Choix | null>).detail);
  };
  window.addEventListener(EVENEMENT, surChangement);
  return () => { window.removeEventListener(EVENEMENT, surChangement); };
}

/**
 * Sends one of the four events.
 *
 * Silent when the tag is not loaded, which is the normal state for a visitor who refused.
 * Calling this from anywhere is therefore safe and needs no guard at the call site: the
 * decision lives here, not spread across the pages.
 */
export function envoyer(evenement: Evenement): void {
  if (!charge || !MESURE) return;
  switch (evenement.nom) {
    case 'page_view':
      gtag('event', 'page_view', { page_path: evenement.chemin });
      break;
    case 'inscription':
      gtag('event', 'sign_up', { method: 'formulaire' });
      break;
    case 'appel_action':
      gtag('event', 'select_content', {
        content_type: 'appel_action',
        item_id: evenement.emplacement,
      });
      break;
    case 'participation':
      // The prize travels as a parameter, which is what the cahier des charges asks for.
      gtag('event', 'participation', { lot: evenement.lot });
      break;
  }
}

/** True when a measurement ID is configured. Used by the preference page to say so. */
export const mesureConfiguree = Boolean(MESURE);
