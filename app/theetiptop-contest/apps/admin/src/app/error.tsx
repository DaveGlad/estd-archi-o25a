'use client';

import { useEffect } from 'react';
import Link from 'next/link';

/**
 * Ce qui s'affiche quand une page du back-office échoue.
 *
 * WHY THE BACK OFFICE GETS ITS OWN, AND A DIFFERENT ONE.
 *
 * The public site tells a visitor the incident is not their fault and offers the home page.
 * That is the wrong message here. The person reading this is an employee at a till or an
 * administrator, mid-task: they need to know whether what they were doing went through,
 * and they need the reference to give whoever they call.
 *
 * The prize hand-over is the case that matters. An employee marks a prize as redeemed, the
 * page errors, and they cannot tell whether the customer in front of them has been served.
 * Saying so plainly is better than a reassuring sentence that hides the question.
 *
 * Next.js replaces a server error's message with an opaque `digest` before it reaches the
 * browser, because the real one can name a table or a host. The digest is the only link
 * between this screen and the server log, so it is shown rather than swallowed.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[ttt-admin] rendu interrompu', error);
  }, [error]);

  return (
    <div className="flex min-h-[70vh] items-center justify-center px-5">
      <div className="w-full max-w-lg text-center">
        <p className="font-serif text-6xl text-accent-strong">Oups</p>

        <h1 className="mt-4 font-serif text-3xl">Cette page n’a pas pu s’afficher</h1>

        <p className="mt-3 text-fg-muted">
          Un incident technique a interrompu l’affichage.{' '}
          <strong>
            Si vous veniez de valider une action, vérifiez son résultat avant de la refaire
          </strong>{' '}
          : elle a pu aboutir malgré cette page.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            onClick={reset}
            className="inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-primary px-5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
          >
            Réessayer
          </button>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-[var(--radius-sm)] border border-border px-5 text-sm font-medium hover:bg-muted"
          >
            Retour à l’accueil
          </Link>
        </div>

        {error.digest ? (
          <p className="mt-8 text-[13px] text-fg-muted">
            Référence de l’incident :{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{error.digest}</code>
          </p>
        ) : null}
      </div>
    </div>
  );
}
