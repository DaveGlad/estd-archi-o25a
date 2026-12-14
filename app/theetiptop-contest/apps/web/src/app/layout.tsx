import type { Metadata } from 'next';
import { Fraunces, Inter } from 'next/font/google';
import './global.css';

import { Analytics } from '../components/analytics/analytics';
import { CookieBanner } from '../components/consent/cookie-banner';
import { RevealObserver } from '../components/motion/reveal-observer';

import { SITE_URL } from '../lib/site-url';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
  axes: ['SOFT', 'WONK'],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Le Grand Jeu Thé Tip Top, 100 % des tickets sont gagnants',
    template: '%s | Le Grand Jeu Thé Tip Top',
  },
  description:
    "Pour l'ouverture de notre dixième boutique à Nice, tout ticket de caisse de plus de 49 € porte un code gagnant. Saisissez le vôtre et découvrez votre lot.",
  openGraph: {
    type: 'website',
    locale: 'fr_FR',
    siteName: 'Le Grand Jeu Thé Tip Top',
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // `suppressHydrationWarning` sur <html>, et nulle part ailleurs.
    //
    // Le script bloquant du <head> pose `data-theme` et `data-motion` sur cet element
    // AVANT la premiere peinture, donc avant l hydratation. Le serveur ne peut pas
    // connaitre ces valeurs : elles viennent du stockage local et d une requete media.
    // React compare alors un attribut qu il n a pas rendu et signale une divergence.
    //
    // L attribut dit a React d ignorer la difference sur CE NOEUD seulement, pas sur ses
    // enfants. Ce n est pas un baillon pose sur un vrai bug : c est le cas exact pour
    // lequel il existe, un attribut volontairement modifie avant l hydratation.
    //
    // L alternative, poser le theme apres l hydratation, rend la page en clair puis
    // bascule en sombre sous les yeux du lecteur a chaque chargement.
    <html
      lang="fr"
      suppressHydrationWarning
      className={`${inter.variable} ${fraunces.variable}`}
    >
      <head>
        {/* Deux décisions prises avant le premier rendu, dans le même script bloquant.

            Le thème, sans quoi l'utilisateur en sombre voit un éclair de fond clair.

            Et l'autorisation d'animer. `data-motion` commande l'état caché des
            révélations : tant qu'il est absent, `.reveal` ne fait rien et la page
            s'affiche entière. Posé ici plutôt que dans un composant client, parce qu'un
            attribut posé après la première peinture laisserait voir le contenu puis le
            cacherait, ce qui est pire que pas d'animation du tout. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              `try{var t=localStorage.getItem('theme');if(t)document.documentElement.dataset.theme=t}catch(e){}` +
              `try{if(matchMedia('(prefers-reduced-motion: no-preference)').matches)document.documentElement.dataset.motion='ok'}catch(e){}`,
          }}
        />
      </head>
      <body>
        {/* Le bandeau de consentement est monté AVANT le contenu, et affiché en bas.
            Sa place dans le document n'est pas sa place à l'écran : rendu en dernier, il
            faudrait traverser toute la page au clavier pour l'atteindre. Rendu ici, il
            est la première chose tabulable, ce qui est la juste place d'une question qui
            ne bloque rien mais attend une réponse. */}
        <CookieBanner />
        {/* Ne charge rien tant que la catégorie « audience » n'est pas accordée.
            Voir lib/analytics.ts : la balise n'est pas dans le <head>, et c'est le
            consentement qui l'y ajoute. */}
        <Analytics />
        {children}
        <RevealObserver />
      </body>
    </html>
  );
}
