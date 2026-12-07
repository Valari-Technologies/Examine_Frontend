/**
 * Line art, drawn by hand in SVG.
 *
 * No raster assets anywhere in this product: these scale to any screen, cost
 * nothing to download, inherit the palette through `currentColor` and the
 * `stroke-brand` / `stroke-accent` utilities, and can never 404.
 *
 * Every drawn path carries `pathLength="1"` and the `ex-ink` class, so the
 * stylesheet can ink it in with a single dash length regardless of the path's
 * real measured geometry. They ink on scroll (inside a Reveal) and again on
 * hover (inside a `group`), which is why the two selectors in index.css both
 * target `.ex-ink`.
 */

const STROKE = {
  fill: 'none' as const,
  strokeWidth: 1.5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Compose: a paper with ruled lines, a nib, and a coral mark in the margin. */
export function ComposeArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 96"
      className={className}
      aria-hidden="true"
      role="presentation"
    >
      <g {...STROKE} className="stroke-brand">
        <path className="ex-ink" pathLength="1" d="M26 10h50l18 18v58H26z" />
        <path className="ex-ink" pathLength="1" d="M76 10v18h18" />
        <path className="ex-ink" pathLength="1" d="M38 44h32" />
        <path className="ex-ink" pathLength="1" d="M38 55h44" />
        <path className="ex-ink" pathLength="1" d="M38 66h26" />
      </g>
      <g {...STROKE} strokeWidth={2} className="stroke-accent">
        {/* The nib, and the tick it has just left behind. */}
        <path className="ex-ink" pathLength="1" d="M84 62 97 49l6 6-13 13-8 2z" />
        <path className="ex-ink" pathLength="1" d="M30 33.5 34 37.5 41 29" />
      </g>
    </svg>
  );
}

/** Distribute: one short address, handed to a row of people. */
export function DistributeArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 120 96"
      className={className}
      aria-hidden="true"
      role="presentation"
    >
      <g {...STROKE} className="stroke-brand">
        {/* The address bar. */}
        <path className="ex-ink" pathLength="1" d="M18 20h84v18H18z" />
        <path className="ex-ink" pathLength="1" d="M31 20v18" />
        {/* Three candidates, no account between them. */}
        <path className="ex-ink" pathLength="1" d="M34 86v-5a8 8 0 0 1 16 0v5" />
        <circle className="ex-ink" pathLength="1" cx="42" cy="66" r="6" />
        <path className="ex-ink" pathLength="1" d="M70 86v-5a8 8 0 0 1 16 0v5" />
        <circle className="ex-ink" pathLength="1" cx="78" cy="66" r="6" />
      </g>
      <g {...STROKE} strokeWidth={2} className="stroke-accent">
        {/* The six digits, abbreviated to a stroke, and the hand-off. */}
        <path className="ex-ink" pathLength="1" d="M40 29h40" />
        <path className="ex-ink" pathLength="1" d="M60 44v10" />
        <path className="ex-ink" pathLength="1" d="M54 48l6 6 6-6" />
      </g>
    </svg>
  );
}

/** Mark: the grid, already filled in, with a rising figure beside it. */
export function MarkArt({ className = '' }: { className?: string }) {
  const columns = [0, 1, 2, 3];
  const rows = [0, 1, 2];

  return (
    <svg
      viewBox="0 0 120 96"
      className={className}
      aria-hidden="true"
      role="presentation"
    >
      <g {...STROKE} className="stroke-brand">
        <path className="ex-ink" pathLength="1" d="M14 18h92v62H14z" />
        <path className="ex-ink" pathLength="1" d="M14 32h92" />
        <path className="ex-ink" pathLength="1" d="M44 18v62" />
        {rows.map((row) => (
          <path
            key={`row-${row}`}
            className="ex-ink"
            pathLength="1"
            d={`M14 ${48 + row * 16}h92`}
          />
        ))}
      </g>
      <g {...STROKE} strokeWidth={2} className="stroke-accent">
        {/* Ticks across the grid: the marking is already done. */}
        {rows.map((row) =>
          columns
            .slice(0, 3 - (row % 2))
            .map((column) => (
              <path
                key={`tick-${row}-${column}`}
                className="ex-ink"
                pathLength="1"
                d={`M${52 + column * 16} ${40 + row * 16}l3 3 5-7`}
              />
            )),
        )}
      </g>
    </svg>
  );
}

/**
 * The swash under a headline phrase: two passes of a brush, deliberately
 * uneven, so the one flourish on the page does not look like a border-bottom.
 */
export function Swash({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 300 12"
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
      role="presentation"
    >
      <path
        className="ex-ink"
        pathLength="1"
        d="M2 8c46-5 92-6 148-5s98 3 148 2"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        className="ex-ink"
        pathLength="1"
        d="M22 11c52-3 104-4 160-3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        opacity="0.55"
      />
    </svg>
  );
}
