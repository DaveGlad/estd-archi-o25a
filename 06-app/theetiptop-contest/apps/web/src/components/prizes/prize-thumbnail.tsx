/**
 * The photograph that sits on a prize card.
 *
 * Keyed by RANK and not by label or identifier. The labels are editorial and get
 * reworded; the database identifier changes on every reseed. The rank is the order filed
 * with the bailiff, 1 to 5, and it is the one thing about a prize that cannot move. A rank
 * with no photograph renders nothing rather than the wrong product.
 *
 * Three formats per size, in the order a browser should prefer them, produced by
 * `tools/build-images.mjs` at build time. Converting on demand would put `sharp` in the
 * production image and make the first visitor to each size pay for it, for five pictures
 * that change about never.
 */

/** Alternative text, written per prize rather than generated. */
const ALTERNATIFS: Record<number, string> = {
  1: 'Coffret Les Recettes de Noël et sa boîte de thé, décor doré sur fond prune.',
  2: 'Boîte de trente sachets Sveltaé, thé vert sencha, maté et guarana, certifiée bio.',
  3: 'Coffret Collection Prestige, boîte verte et or entourée de cinq boîtes de thé.',
  4: 'Coffret pentagonal illustré d’une forêt, accompagné de six petites boîtes.',
  5: 'Coffret Collection Découverte et ses cinq thés, du Thé des Cimes au Cassis Menthe.',
};

export function PrizeThumbnail({ rank }: { rank: number }) {
  const alternatif = ALTERNATIFS[rank];
  if (!alternatif) return null;

  const base = `/produits/lot-${rank}`;

  return (
    // A medallion: a filled disc with a hairline, the photograph inset inside it.
    //
    // Floating on the page the five shots read as five loose cut-outs, each with its own
    // silhouette and its own patch of background, and the row lost its rhythm. The disc
    // gives them one shape and one edge, which is what makes the five cards look like a
    // set rather than a collage.
    //
    // `bg-surface` rather than transparent: the studio grounds are a warm off-white, and
    // on the card's own surface they would leave a visible square inside the circle.
    <span className="block size-[96px] overflow-hidden rounded-full border border-border bg-surface shadow-[0_2px_10px_-4px_rgb(0_0_0/0.18)]">
      <picture>
        <source
          type="image/avif"
          srcSet={`${base}-180.avif 180w, ${base}-360.avif 360w`}
          sizes="96px"
        />
        <source
          type="image/webp"
          srcSet={`${base}-180.webp 180w, ${base}-360.webp 360w`}
          sizes="96px"
        />
        <img
          src={`${base}-180.jpg`}
          srcSet={`${base}-180.jpg 180w, ${base}-360.jpg 360w`}
          sizes="96px"
          width={96}
          height={96}
          loading="lazy"
          decoding="async"
          alt={alternatif}
          // `object-contain` and not `cover`. The five shots are composed differently: the
          // Christmas box is tall and narrow, the Sveltaé carton is wide and flat. A crop
          // to fill the disc would behead one and leave the other swimming. Fitting inside
          // it, with padding so nothing touches the rim, keeps every product whole.
          className="size-full object-contain p-2.5"
        />
      </picture>
    </span>
  );
}
