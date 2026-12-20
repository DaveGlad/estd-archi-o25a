/**
 * The cookie consent store.
 *
 * One module owns the decision, and everything else asks it: the banner, the preference
 * page at `/cookies`, and whatever eventually loads the audience measurement. A second
 * copy of this logic would be a second definition of "has the visitor agreed", which is
 * the kind of divergence that ends up loading a tracker for someone who refused.
 *
 * WHAT THE LAW ACTUALLY REQUIRES, and why each piece below exists.
 *
 * Refusing must be as easy as accepting. That is a layout obligation, honoured in the
 * banner, but it starts here: `refuserTout()` is a single call that writes a complete
 * decision, exactly like `accepterTout()`. There is no path where refusing takes an extra
 * step or leaves the question open.
 *
 * Silence is not consent. There is no "dismiss" that writes anything. A visitor who
 * ignores the banner keeps `null`, which every caller must read as refusal -- see
 * `categorieAutorisee`, which defaults to false rather than to "not yet decided".
 *
 * A choice expires. The CNIL caps the lifetime of a consent at thirteen months, and the
 * cahier de légalité states thirteen months for audience data. After that the record is
 * treated as absent and the banner asks again, rather than inferring that a decision made
 * over a year ago still holds.
 *
 * A choice is revocable. `effacer()` exists for the preference page, and the stored date
 * is kept so the team can say when a given consent was collected.
 *
 * WHY localStorage AND NOT A COOKIE.
 *
 * Storing the consent in a cookie would send it on every request to the server, which is
 * exactly what the visitor is being asked about. The decision is read on the client, by
 * the client, and the only thing it gates is a client-side script. Nothing on the server
 * needs it, so nothing on the server receives it.
 */

/** The non-essential categories. Necessary cookies are not here: they are not optional. */
export type Categorie = 'audience' | 'social';

export type Choix = Readonly<Record<Categorie, boolean>>;

interface Enregistrement {
  /** Bumped when the categories change, which invalidates every stored decision. */
  readonly version: number;
  /** ISO date of collection, kept as proof and used for the thirteen-month expiry. */
  readonly date: string;
  readonly choix: Choix;
}

const CLE = 'ttt.consentement';

/**
 * Raised when the categories offered change.
 *
 * A decision taken about two categories says nothing about a third, so the stored record
 * stops being an answer to the question now being asked, and the banner comes back.
 */
const VERSION = 1;

/** Thirteen months, the CNIL ceiling, in milliseconds. */
const DUREE_MS = 13 * 30 * 24 * 60 * 60 * 1000;

/** Fired on the window whenever the decision changes, so open views can follow it. */
export const EVENEMENT = 'ttt:consentement';

export const REFUS_TOTAL: Choix = { audience: false, social: false };
export const ACCORD_TOTAL: Choix = { audience: true, social: true };

function estEnregistrement(valeur: unknown): valeur is Enregistrement {
  if (typeof valeur !== 'object' || valeur === null) return false;
  const v = valeur as Record<string, unknown>;
  if (typeof v['version'] !== 'number' || typeof v['date'] !== 'string') return false;
  const choix = v['choix'];
  if (typeof choix !== 'object' || choix === null) return false;
  const c = choix as Record<string, unknown>;
  return typeof c['audience'] === 'boolean' && typeof c['social'] === 'boolean';
}

/**
 * The decision on record, or `null` when there is none to honour.
 *
 * `null` covers four cases that callers must treat identically: never asked, storage
 * unavailable, a record written by an older version of the categories, and a record older
 * than thirteen months. None of them is permission.
 */
export function lire(): Choix | null {
  if (typeof window === 'undefined') return null;
  try {
    const brut = window.localStorage.getItem(CLE);
    if (!brut) return null;

    const enregistrement: unknown = JSON.parse(brut);
    if (!estEnregistrement(enregistrement)) return null;
    if (enregistrement.version !== VERSION) return null;

    const age = Date.now() - new Date(enregistrement.date).getTime();
    if (!Number.isFinite(age) || age > DUREE_MS) return null;

    return enregistrement.choix;
  } catch {
    // Private browsing, a full quota or a corrupted value. Treated as "no decision",
    // which asks again rather than assuming agreement.
    return null;
  }
}

/** Writes a decision and tells the rest of the page. */
export function enregistrer(choix: Choix): void {
  if (typeof window === 'undefined') return;
  const enregistrement: Enregistrement = {
    version: VERSION,
    date: new Date().toISOString(),
    choix,
  };
  try {
    window.localStorage.setItem(CLE, JSON.stringify(enregistrement));
  } catch {
    // The decision cannot be remembered, but it still applies to this page: the event
    // below is dispatched either way, so nothing is loaded against the visitor's wish.
  }
  window.dispatchEvent(new CustomEvent<Choix>(EVENEMENT, { detail: choix }));
}

export const accepterTout = (): void => { enregistrer(ACCORD_TOTAL); };
export const refuserTout = (): void => { enregistrer(REFUS_TOTAL); };

/** Removes the decision, which brings the banner back. Used by the preference page. */
export function effacer(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CLE);
  } catch { /* nothing stored means nothing to remove */ }
  window.dispatchEvent(new CustomEvent<Choix | null>(EVENEMENT, { detail: null }));
}

/**
 * The question every consumer should ask before loading anything.
 *
 * Written so that the absence of an answer reads as a refusal at the call site, without
 * the caller having to remember to handle `null`.
 */
export function categorieAutorisee(categorie: Categorie): boolean {
  return lire()?.[categorie] ?? false;
}

/** The date a consent was collected, for an access request or an audit. */
export function dateDuChoix(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const brut = window.localStorage.getItem(CLE);
    if (!brut) return null;
    const e: unknown = JSON.parse(brut);
    return estEnregistrement(e) ? e.date : null;
  } catch {
    return null;
  }
}
