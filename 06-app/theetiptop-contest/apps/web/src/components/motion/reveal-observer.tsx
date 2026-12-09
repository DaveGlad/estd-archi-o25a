'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Reveals every `.reveal` on the page, once.
 *
 * Mounted once in the layout. It renders nothing.
 *
 * WHY NOT `animation-timeline: view()`.
 *
 * The scroll-driven version was written first, and it is the better technique on paper:
 * no JavaScript, no observer, the whole thing on the compositor. It has one property that
 * disqualifies it here, and it is not a detail. A scroll timeline is BIDIRECTIONAL by
 * construction: the animation's progress is the element's position, so scrolling back up
 * plays it in reverse and a card the reader has already read fades back to nothing. The
 * measurement was unambiguous, opacity 1 at the centre of the screen and opacity 0 after
 * scrolling up eight hundred pixels.
 *
 * A reveal is a one-way statement: this arrived. CSS alone cannot express "once", so the
 * once is expressed here, in about twenty lines, and the animation itself stays in CSS.
 *
 * WHY AN OBSERVER AND NOT A SCROLL HANDLER.
 *
 * `IntersectionObserver` is told what to watch and calls back off the main thread's
 * critical path. A scroll listener runs on every frame of every scroll, and each callback
 * that reads a position forces a layout. On a page with ten watched elements that is ten
 * forced layouts per frame, which is how a reveal ends up making the page it decorates
 * feel slower.
 *
 * WHY NOTHING IS HIDDEN WITHOUT THIS.
 *
 * The hidden state lives behind `[data-motion='ok']` on the document element, set by the
 * inline script in `layout.tsx` before the first paint. Without JavaScript the attribute
 * never appears, so `.reveal` is a class that does nothing and the page renders in full.
 * The alternative, hiding in CSS and revealing in JavaScript, turns a script failure into
 * a blank page.
 */
export function RevealObserver() {
  // Re-scan after a client navigation: the App Router swaps the tree without remounting
  // this component, so a page reached by a link would otherwise carry hidden content for
  // ever.
  const pathname = usePathname();

  useEffect(() => {
    const racine = document.documentElement;
    if (racine.dataset['motion'] !== 'ok') return;

    const cibles = document.querySelectorAll<HTMLElement>('.reveal, .reveal-zoom, .barre-remplit');
    if (cibles.length === 0) return;

    const observateur = new IntersectionObserver(
      (entrees) => {
        for (const entree of entrees) {
          if (!entree.isIntersecting) continue;
          entree.target.classList.add('vu');
          // Once seen, forgotten. Leaving it observed keeps the callback firing on every
          // crossing for the life of the page, for an element that will never change again.
          observateur.unobserve(entree.target);
        }
      },
      {
        // Fires when a tenth of the element has entered, and only once it is 80 pixels
        // above the bottom edge. Revealing exactly at the edge means the animation plays
        // while the element is still half off screen, and the reader sees the end of it
        // rather than the whole.
        threshold: 0.1,
        rootMargin: '0px 0px -80px 0px',
      },
    );

    for (const [index, cible] of [...cibles].entries()) {
      // The stagger, carried per element rather than per column. The CSS version keyed it
      // to `nth-child`, which breaks the moment a grid has a different number of columns
      // at a different width: the sweep restarts mid-row and reads as a stutter.
      //
      // Modulo three so a long list does not end up with a two-second delay at the bottom.
      cible.style.setProperty('--i', String(index % 3));
      observateur.observe(cible);
    }

    return () => { observateur.disconnect(); };
  }, [pathname]);

  return null;
}
