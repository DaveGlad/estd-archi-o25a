'use client';

import { Download } from 'lucide-react';
import { Button } from '@theetiptop-contest/ui/button';

/**
 * Télécharge le règlement, avec le design du site.
 *
 * WHY `window.print()` AND NOT A PDF FILE.
 *
 * A file in `public/` would be a second copy of the rules, and the page already renders
 * them from the contest row: the dates, the bailiff's name and the minimum purchase all
 * come from the database. A static PDF would drift away from the page on the first change
 * and nobody would notice, because nothing compares the two.
 *
 * Printing renders what the visitor is reading, so the two cannot disagree. Every browser
 * offers "Save as PDF" in that dialog, which is the download the button promises.
 *
 * The result carries the site's design rather than a bare page: `@media print` in
 * packages/ui/src/styles/theme.css already forces white, hides the header, the footer, the
 * navigation and the buttons, and keeps the typography. That stylesheet was written for the
 * prize page and the statistics; the rules get it for free.
 *
 * `data-print="hide"` on the wrapper: the rule above hides `button` on paper, but this one
 * sits inside the printed flow, and a button whose own click produced the page should not
 * appear on it.
 *
 * A client component for one reason only: `window` does not exist on the server, and the
 * page itself stays a server component that reads the contest.
 */
export function BoutonTelechargerReglement() {
  return (
    <span data-print="hide">
      <Button variant="secondary" onClick={() => window.print()}>
        <Download className="size-4" aria-hidden="true" />
        Télécharger le règlement en PDF
      </Button>
    </span>
  );
}
