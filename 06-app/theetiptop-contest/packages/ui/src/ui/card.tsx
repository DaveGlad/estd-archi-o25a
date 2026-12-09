import type { ComponentProps, ReactNode } from 'react';
import { cn } from '../lib/utils';

/**
 * The card carries a light inner rule along its top edge.
 *
 * That is what gives it relief without a drop shadow, and what avoids the flat
 * "outlined rectangle" look a plain border produces.
 */
export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-[14px] border border-border bg-surface',
        'shadow-[0_1px_0_0_color-mix(in_oklab,var(--bg)_70%,white)_inset]',
        className
      )}
      {...props}
    />
  );
}

/**
 * Clickable variant. The hover lift stays at a single pixel: enough to read as
 * interactive, not enough to make a grid of cards feel unstable.
 */
/**
 * A card that responds to the pointer.
 *
 * The motion lives in `styles/motion.css`, under `carte-reactive`, and not in utility
 * classes here. Two reasons, and the second is why this was rewritten.
 *
 * A card knows how a card behaves. When a page sets the lift distance on each instance,
 * the site ends up with four different lifts and three different durations, and nobody
 * notices until they are side by side.
 *
 * And the hover state has to be defined ONCE. This component used to carry
 * `hover:-translate-y-px` while a page added a second class that also set `transform` on
 * the same element, with a different distance and a different duration. Both were in the
 * markup, one silently won, and the value anyone read in either place was not the value
 * on screen.
 */
export function CardInteractive({ className, ...props }: ComponentProps<'div'>) {
  return <Card className={cn('carte-reactive', className)} {...props} />;
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-6 pt-6 pb-1', className)} {...props} />;
}

/**
 * `children` is required, not optional.
 *
 * That is what satisfies `jsx-a11y/heading-has-content`, and the rule is right: an empty
 * heading is announced by a screen reader as a heading with nothing in it, which breaks
 * heading navigation on the page. Making the prop required turns a runtime accessibility
 * defect into a compile error.
 *
 * It also rules out the pattern that produced the empty heading in the first place, a
 * title rendered from a value that can be undefined. The caller now has to decide what to
 * show instead.
 */
export function CardTitle({
  className,
  children,
  ...props
}: ComponentProps<'h2'> & { children: ReactNode }) {
  return (
    <h2
      className={cn('text-[19px] leading-[1.3] font-semibold tracking-[-0.01em]', className)}
      {...props}
    >
      {children}
    </h2>
  );
}

export function CardBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('px-6 py-5', className)} {...props} />;
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'border-t border-border px-6 py-4 text-[14px] leading-[1.5]',
        className
      )}
      {...props}
    />
  );
}
