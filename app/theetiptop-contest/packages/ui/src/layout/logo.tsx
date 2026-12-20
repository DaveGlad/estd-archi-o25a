import { cn } from '../lib/utils';

/**
 * Thé Tip Top brand mark.
 *
 * The client's own mark, delivered as two PNG files: a chalice of tea seen in elevation,
 * ornamented in gold, a stylised leaf rising from it in a curl of steam. Two files and not
 * one because the artwork is drawn for a light ground and for a dark ground, with
 * different gold values in each; a single file tinted by CSS would lose that.
 *
 * It is a bitmap, and that is a real constraint rather than a preference. It cannot be
 * recoloured for a one-colour stamp or an engraving, and it goes soft if ever asked for
 * more pixels than the three exports below hold. The right thing to obtain from the
 * designer is a vector original; until then these are the uses the site actually has, each
 * exported at twice its display height.
 *
 * The exports are produced by `04-design/build-logo.py`, which keys out the backgrounds --
 * neither source file has an alpha channel, and dropped in raw each shows a rectangle
 * around the mark -- and separates the symbol from the wordmark at the empty band it
 * measures between them.
 *
 * The WORDMARK stays live text, in `Logo` below. The delivered one is a raster too, and
 * setting the name as text keeps it selectable, searchable, readable by a screen reader,
 * and correct in both themes without a second image.
 */

/**
 * Display heights, in CSS pixels.
 *
 * Raised from 28/36/48. At 36 the lockup measured 83 pixels wide in a header whose own
 * buttons are 40 tall, and the mark read as a footnote beside them. At 52 it sits level
 * with the navigation and holds the corner, which is what a header logo is for.
 */
const HAUTEURS = { sm: 36, md: 52, lg: 72 } as const;

export function LogoMark({
  className,
  size = 'md',
}: {
  className?: string;
  size?: keyof typeof HAUTEURS;
}) {
  const hauteur = HAUTEURS[size];
  // The symbol is about one wide to two and a quarter tall, measured on the artwork.
  const largeur = Math.round(hauteur * 0.445);

  return (
    <span
      className={cn('relative inline-block shrink-0', className)}
      style={{ width: largeur, height: hauteur }}
    >
      {/*
        Both variants are in the markup, and the theme shows one. The alternative,
        swapping `src` from JavaScript, needs the theme before the first paint: the
        server does not know it, so the mark would flash the wrong version on every
        load. CSS decides, and nothing flashes.

        `aria-hidden` on both, because the name follows as text right beside them. A
        screen reader that announced the mark too would read the brand twice.
      */}
      <img
        src={`/marque/symbole-clair-${hauteur * 2 <= 80 ? 80 : 160}.png`}
        alt=""
        aria-hidden="true"
        width={largeur}
        height={hauteur}
        className="absolute inset-0 h-full w-full object-contain dark:hidden"
      />
      <img
        src={`/marque/symbole-fonce-${hauteur * 2 <= 80 ? 80 : 160}.png`}
        alt=""
        aria-hidden="true"
        width={largeur}
        height={hauteur}
        className="absolute inset-0 hidden h-full w-full object-contain dark:block"
      />
    </span>
  );
}

/**
 * Full logotype: the horizontal lockup the client's mark did not have.
 *
 * The two delivered files are portrait, around 690 by 950. A header is about seventy
 * pixels tall; the full lockup scaled to fit would set the wordmark at four pixels high.
 * `04-design/build-logo.py` therefore separates the symbol from the wordmark, at the empty
 * band it measures between them, and lays them out side by side. The ratio below, 2.3 to
 * 1, is measured on that composition rather than chosen.
 *
 * Two variants, and each is on the ground it was drawn for. The dark file sets the
 * wordmark in gold, which needs a dark ground: on the warm off-white of the light header
 * it falls under the contrast the legal notice commits to, and the pale rim left by the
 * key becomes visible. The light file sets it in deep green, which disappears on a dark
 * ground. Neither covers both, so both ship and CSS picks.
 *
 * `alt` carries the brand name, which is the correct treatment for a logo image: the
 * wordmark IS the name here, so a screen reader must read it, and `aria-hidden` would
 * leave the link to the home page announced as nothing at all.
 */
export function Logo({
  className,
  withWordmark = true,
  size = 'md',
}: {
  className?: string;
  /** False keeps the symbol alone, for a favicon-sized slot or a tight footer column. */
  withWordmark?: boolean;
  size?: keyof typeof HAUTEURS;
}) {
  if (!withWordmark) {
    return (
      <span className={cn('inline-flex items-center', className)}>
        <LogoMark size={size} />
        <span className="sr-only">Thé Tip Top</span>
      </span>
    );
  }

  const hauteur = HAUTEURS[size];
  const largeur = Math.round(hauteur * 2.3);
  // The export whose pixels cover twice the display width, and no more. A 480 file behind
  // a 120 pixel slot is four times the pixels anyone can see, downloaded on every page.
  const source = largeur * 2 <= 240 ? 240 : 480;

  return (
    <span
      className={cn('relative inline-block shrink-0', className)}
      style={{ width: largeur, height: hauteur }}
    >
      <img
        src={`/marque/horizontal-clair-${source}.png`}
        alt="Thé Tip Top"
        width={largeur}
        height={hauteur}
        className="absolute inset-0 h-full w-full object-contain object-left dark:hidden"
      />
      <img
        src={`/marque/horizontal-fonce-${source}.png`}
        alt=""
        aria-hidden="true"
        width={largeur}
        height={hauteur}
        className="absolute inset-0 hidden h-full w-full object-contain object-left dark:block"
      />
    </span>
  );
}
