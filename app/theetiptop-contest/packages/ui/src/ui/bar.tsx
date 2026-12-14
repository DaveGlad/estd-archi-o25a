/**
 * Proportion gauge.
 *
 * The fill always keeps two visible pixels, including at zero per cent. Without that floor
 * a zero value and a missing value look identical, and on the prize distribution page,
 * "0 % of the codes" and "no data" are very different statements.
 */
export function Bar({
  label,
  value,
  max,
  caption,
}: {
  label: string;
  value: number;
  max: number;
  caption?: string;
}) {
  const pct = max === 0 ? 0 : Math.round((value / max) * 100);

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[14.5px] leading-[1.4]">{label}</span>
        <span className="text-[13px] leading-[1.4] text-fg-muted tabular-nums">
          {caption ?? `${pct} %`}
        </span>
      </div>
      <div
        className="h-1.5 overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`${label} : ${caption ?? `${pct} %`}`}
      >
        {/*
          The fill grows from its left edge as the reader reaches it, driven by the
          scroll timeline in `motion.css`.

          The WIDTH stays fixed and the animation scales the element. Animating the width
          itself would relayout the bar on every frame, and a page carrying five of them
          would do that five times per frame. `transform: scaleX` is composited, so the
          browser does no layout at all.
        */}
        <div
          className="barre-remplit h-full rounded-full bg-primary"
          style={{ width: `max(2px, ${pct}%)` }}
        />
      </div>
    </div>
  );
}
