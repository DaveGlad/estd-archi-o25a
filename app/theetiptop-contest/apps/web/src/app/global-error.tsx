'use client';

import { useEffect } from 'react';
import { Fraunces, Inter } from 'next/font/google';
import './global.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
  axes: ['SOFT', 'WONK'],
});

/**
 * Le dernier filet, quand c'est la mise en page racine elle-même qui échoue.
 *
 * WHY IT CARRIES ITS OWN `<html>` AND `<body>`.
 *
 * This boundary REPLACES the root layout rather than rendering inside it. If the layout
 * is what threw, rendering into it would throw again, so Next.js requires the document
 * shell here. That is also why the fonts and the stylesheet are imported a second time:
 * nothing from the layout is available, and without them this page would appear in Times
 * New Roman on white -- which reads as a crashed server rather than as a handled error.
 *
 * `not-found.tsx` does the same for the same reason.
 *
 * In practice this file almost never renders: `(public)/error.tsx` catches anything a page
 * throws. It exists for the case it cannot catch, and the cost of not having it is the
 * browser's own error page, in English, with no way back.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[ttt] mise en page racine interrompue', error);
  }, [error]);

  return (
    <html lang="fr">
      <body className={`${inter.variable} ${fraunces.variable}`}>
        <div className="flex min-h-screen items-center justify-center px-5">
          <div className="w-full max-w-lg text-center">
            <p className="font-serif text-6xl text-accent-strong">Oups</p>

            <h1 className="mt-4 font-serif text-3xl">Le site est momentanément indisponible</h1>

            <p className="mt-3 text-fg-muted">
              Un incident technique empêche l’affichage. Nous en sommes informés. Réessayez
              dans quelques instants.
            </p>

            <button
              type="button"
              onClick={reset}
              className="mt-8 inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-primary px-5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
            >
              Réessayer
            </button>

            {error.digest ? (
              <p className="mt-8 text-[13px] text-fg-muted">
                Référence de l’incident :{' '}
                <code className="rounded bg-muted px-1.5 py-0.5 font-mono">
                  {error.digest}
                </code>
              </p>
            ) : null}
          </div>
        </div>
      </body>
    </html>
  );
}
