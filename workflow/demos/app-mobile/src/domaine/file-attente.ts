/**
 * The offline queue, which is the reason this application exists as an application.
 *
 * A customer plays a code in a shop. Shops have thick walls and one bar of signal, and the
 * till area is usually the worst spot in the room. A web page in that situation shows an
 * error and loses the code; an installed application can hold it and send it when the
 * signal comes back, and that difference is the whole argument for the mobile shape in
 * CST part B.
 *
 * Three properties, and each one was a defect before it was a rule:
 *
 *   1. A code is queued ONCE. Pressing "play" three times while nothing moves on screen
 *      must not produce three participations, which is also what the server's unique
 *      index would refuse, with an error the customer cannot interpret.
 *
 *   2. Retries back off. A queue that retries every second on a dead connection empties
 *      the battery and never succeeds; the delay doubles up to a ceiling.
 *
 *   3. A code refused by the server is NOT retried. "Already played" and "does not exist"
 *      are final answers, and retrying them forever is how a queue stops draining.
 */

export type EtatEntree = 'en-attente' | 'envoi' | 'envoye' | 'refuse';

export interface Entree {
  readonly code: string;
  /** Milliseconds since the epoch. Injected, never read from a clock inside this module. */
  readonly ajouteA: number;
  etat: EtatEntree;
  tentatives: number;
  /** Set when the server refuses the code, and shown to the customer as is. */
  motifDeRefus?: string;
  /** Earliest moment the next attempt may run, for the back off. */
  prochainEssaiA: number;
}

/** First retry delay, then doubled. */
const DELAI_INITIAL_MS = 2_000;

/** Ceiling, so a queue left running overnight does not reach an hour between attempts. */
const DELAI_MAX_MS = 5 * 60_000;

/** Beyond this the entry is kept but stops being retried automatically. */
export const TENTATIVES_MAX = 8;

export type Reponse =
  | { issue: 'accepte' }
  | { issue: 'refuse'; motif: string }
  | { issue: 'reseau' };

/** What the queue needs from the outside. Injected, so the tests need no network. */
export interface Dependances {
  /** Sends one code. Rejects only on a programming error, never on a network failure. */
  envoyer(code: string): Promise<Reponse>;
  /** Current time in milliseconds. Injected so the back off can be tested without waiting. */
  maintenant(): number;
}

export class FileDAttente {
  private readonly entrees = new Map<string, Entree>();

  /**
   * The field is declared and assigned, rather than written as a constructor parameter
   * property.
   *
   * `constructor(private readonly deps)` is shorter and it is the form everyone reaches
   * for, but it is one of the few pieces of TypeScript that EMITS code rather than
   * disappearing. Node's type stripping refuses it outright, and so does any toolchain
   * that erases types instead of compiling them, which includes the bundler this
   * application ships through. Four extra lines here buy a domain that runs under the
   * runtime, the test runner and the bundler without a transform in between.
   */
  private readonly deps: Dependances;

  constructor(deps: Dependances) {
    this.deps = deps;
  }

  /**
   * Queues a code, or returns the existing entry.
   *
   * The return value says which of the two happened, because the screen has to tell a
   * customer "already queued" rather than silently doing nothing, which reads as a broken
   * button and produces the third press.
   */
  ajouter(code: string): { nouveau: boolean; entree: Entree } {
    const existante = this.entrees.get(code);
    if (existante) return { nouveau: false, entree: existante };

    const entree: Entree = {
      code,
      ajouteA: this.deps.maintenant(),
      etat: 'en-attente',
      tentatives: 0,
      prochainEssaiA: this.deps.maintenant(),
    };

    this.entrees.set(code, entree);
    return { nouveau: true, entree };
  }

  /** Entries still worth sending, oldest first so the queue drains in order. */
  enAttente(): Entree[] {
    const maintenant = this.deps.maintenant();
    return [...this.entrees.values()]
      .filter(
        (entree) =>
          entree.etat === 'en-attente' &&
          entree.tentatives < TENTATIVES_MAX &&
          entree.prochainEssaiA <= maintenant,
      )
      .sort((a, b) => a.ajouteA - b.ajouteA);
  }

  /** Everything the queue holds, for the screen that lists it. */
  tout(): Entree[] {
    return [...this.entrees.values()].sort((a, b) => a.ajouteA - b.ajouteA);
  }

  /**
   * Sends one entry and records what came back.
   *
   * Separated from `vider` so a test can drive the state machine one step at a time, and
   * so the screen can retry a single entry on demand without draining the whole queue.
   */
  async envoyerUne(entree: Entree): Promise<EtatEntree> {
    entree.etat = 'envoi';
    entree.tentatives += 1;

    const reponse = await this.deps.envoyer(entree.code);

    if (reponse.issue === 'accepte') {
      entree.etat = 'envoye';
      return entree.etat;
    }

    if (reponse.issue === 'refuse') {
      // Final. The server has decided, and asking again will not change the answer.
      entree.etat = 'refuse';
      entree.motifDeRefus = reponse.motif;
      return entree.etat;
    }

    // Network. Back off and try again later.
    entree.etat = 'en-attente';
    const delai = Math.min(
      DELAI_INITIAL_MS * 2 ** (entree.tentatives - 1),
      DELAI_MAX_MS,
    );
    entree.prochainEssaiA = this.deps.maintenant() + delai;
    return entree.etat;
  }

  /**
   * Drains what is due, once.
   *
   * Sequential rather than parallel, deliberately. Ten codes sent at once on a connection
   * that is barely up produce ten timeouts; sent one after another, the first failure
   * tells us the network is still down and the rest keep their attempt count intact.
   */
  async vider(): Promise<{ envoyes: number; refuses: number; reportes: number }> {
    let envoyes = 0;
    let refuses = 0;
    let reportes = 0;

    for (const entree of this.enAttente()) {
      const etat = await this.envoyerUne(entree);
      if (etat === 'envoye') envoyes += 1;
      else if (etat === 'refuse') refuses += 1;
      else {
        reportes += 1;
        // The connection is down. Carrying on would burn an attempt on every remaining
        // entry for the same reason, and push them all into a long back off.
        break;
      }
    }

    return { envoyes, refuses, reportes };
  }

  /** Entries that will not be retried without the customer asking. */
  bloquees(): Entree[] {
    return this.tout().filter(
      (entree) => entree.etat === 'refuse' || entree.tentatives >= TENTATIVES_MAX,
    );
  }

  /** Forgets what has been settled, so the queue does not grow without bound. */
  purger(): number {
    let retires = 0;
    for (const [code, entree] of this.entrees) {
      if (entree.etat === 'envoye') {
        this.entrees.delete(code);
        retires += 1;
      }
    }
    return retires;
  }

  /** Restores a queue saved to the device. The application is killed between sessions. */
  static restaurer(deps: Dependances, entrees: readonly Entree[]): FileDAttente {
    const file = new FileDAttente(deps);
    for (const entree of entrees) {
      // An entry saved mid send was interrupted by the application closing; it never
      // reached the server, or it did and the answer was lost. Either way it goes back in
      // the queue, and the server's unique index is what settles the duplicate.
      file.entrees.set(entree.code, {
        ...entree,
        etat: entree.etat === 'envoi' ? 'en-attente' : entree.etat,
      });
    }
    return file;
  }

  /** Serialises for storage on the device. */
  serialiser(): Entree[] {
    return this.tout();
  }
}
