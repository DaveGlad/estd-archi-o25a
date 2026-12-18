'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RefreshCw } from 'lucide-react';
import { Container } from '@theetiptop-contest/ui/container';
import { Button } from '@theetiptop-contest/ui/button';

/**
 * Ce qui s'affiche quand une page du site public échoue.
 *
 * WHY THIS FILE EXISTS.
 *
 * Without it Next.js renders its own boundary, which says "This page couldn't load" in
 * English on a site that is entirely in French, with no way back and nothing to report.
 * Build 68 of develop caught exactly that: after signing in, `/participer` answered with
 * that heading instead of "Bonjour {prénom}", and the only reason anybody saw it is that a
 * test asserted on the heading.
 *
 * A server component that throws is not rare. `getCurrentUser` returns null on 401 and
 * rethrows everything else, so a rate-limited or briefly unavailable API takes the page
 * down. That behaviour is defensible -- pretending a 429 means "signed out" would send the
 * visitor to the sign-in form for no reason -- but it has to surface as something readable.
 *
 * WHY THE DIGEST IS SHOWN.
 *
 * Next.js replaces the message of a server-side error with an opaque `digest` before it
 * reaches the browser, deliberately: the real message can name a table or a host. The
 * digest is the only thread between what the visitor saw and the line in the server log,
 * so it belongs on screen, discreetly, where someone can read it out over the phone.
 *
 * `reset()` re-renders the segment without a full page load, which is enough when the cause
 * was transient. The link home is there for when it was not.
 */
export default function PublicError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Rendu visible dans la console du navigateur pour quiconque regarde, et capte par la
    // supervision cote serveur. Sans ca l'erreur disparait silencieusement.
    console.error('[ttt] rendu interrompu', error);
  }, [error]);

  return (
    <Container className="flex min-h-[60vh] items-center justify-center py-16">
      <div className="w-full max-w-lg text-center">
        <p className="font-serif text-6xl text-accent-strong">Oups</p>

        <h1 className="mt-4 font-serif text-3xl">Cette page n’a pas pu s’afficher</h1>

        <p className="mt-3 text-fg-muted">
          L’incident vient de chez nous, pas de vous. Vos gains et vos codes déjà joués ne
          sont pas affectés. Réessayez dans un instant.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button onClick={reset}>
            <RefreshCw className="size-4" aria-hidden="true" />
            Réessayer
          </Button>
          <Link
            href="/"
            className="inline-flex h-11 items-center rounded-[var(--radius-sm)] border border-border px-5 text-sm font-medium hover:bg-muted"
          >
            Retour à l’accueil
          </Link>
          <Link
            href="/contact"
            className="inline-flex h-11 items-center rounded-[var(--radius-sm)] border border-border px-5 text-sm font-medium hover:bg-muted"
          >
            Nous signaler le problème
          </Link>
        </div>

        {error.digest ? (
          <p className="mt-8 text-[13px] text-fg-muted">
            Référence de l’incident :{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{error.digest}</code>
          </p>
        ) : null}
      </div>
    </Container>
  );
}
