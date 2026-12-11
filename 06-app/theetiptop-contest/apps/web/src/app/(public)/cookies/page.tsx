import type { Metadata } from 'next';
import { Container, PageHeader } from '@theetiptop-contest/ui/container';

import { CookiePreferences } from '../../../components/consent/cookie-preferences';

export const metadata: Metadata = {
  title: 'Gestion des cookies',
  robots: { index: false, follow: true },
};

/**
 * The page stays a server component so its metadata is still statically known; the part
 * that reads and writes the visitor's decision is the client component below. Making the
 * whole page a client component to get two checkboxes working would have cost the
 * metadata export for nothing.
 */
export default function CookiesPage() {
  return (
    <>
      <PageHeader
        title="Gestion des cookies"
        intro="Vous décidez, catégorie par catégorie. Refuser est aussi simple qu’accepter, et votre choix reste modifiable à tout moment depuis cette page."
      />
      <Container className="py-14">
        <CookiePreferences />
      </Container>
    </>
  );
}
