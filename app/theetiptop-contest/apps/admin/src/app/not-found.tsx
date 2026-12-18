import Link from 'next/link';
import type { Metadata } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import './global.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
  axes: ['SOFT', 'WONK'],
});

export const metadata: Metadata = {
  title: 'Page introuvable',
  robots: { index: false, follow: false },
};

/**
 * Le 404 du back-office.
 *
 * WHY IT LOADS THE FONTS AND THE STYLESHEET AGAIN.
 *
 * A root `not-found.tsx` renders OUTSIDE the root layout, so nothing it provides is
 * available here. Without these three lines the page appears in Times New Roman on white,
 * which an employee reads as a broken server rather than as a wrong address. The public
 * site's `not-found.tsx` does the same, for the same reason.
 *
 * WHY THE LINKS DIFFER FROM THE PUBLIC ONES.
 *
 * Both roles land here and neither can reach the other's area: an employee opening /admin
 * is sent back to the shop space by the server. Offering both entrances lets whoever it is
 * pick theirs, rather than guessing at a single link that works for half the staff.
 */
export default function AdminNotFound() {
  return (
    <div
      className={`${inter.variable} ${fraunces.variable} flex min-h-screen items-center justify-center px-5`}
    >
      <div className="w-full max-w-lg text-center">
        <p className="font-serif text-7xl text-accent-strong">404</p>

        <h1 className="mt-4 font-serif text-3xl">Cette page n’existe pas</h1>

        <p className="mt-3 text-fg-muted">
          L’adresse est peut-être incomplète. Vous n’avez accès qu’à l’espace de votre rôle,
          et une page de l’autre espace apparaît aussi comme introuvable.
        </p>

        <ul className="mt-8 flex flex-wrap justify-center gap-3">
          <li>
            <Link
              href="/admin"
              className="inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-primary px-5 text-sm font-medium text-primary-fg hover:bg-primary-hover"
            >
              Espace administrateur
            </Link>
          </li>
          <li>
            <Link
              href="/employe"
              className="inline-flex h-11 items-center rounded-[var(--radius-sm)] border border-border px-5 text-sm font-medium hover:bg-muted"
            >
              Espace boutique
            </Link>
          </li>
        </ul>
      </div>
    </div>
  );
}
