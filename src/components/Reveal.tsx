import { useEffect, useRef, useState } from 'react';
import { cn } from '../lib/format';

/**
 * Reveals its children when they scroll into view.
 *
 * An IntersectionObserver rather than a scroll listener: the browser does the
 * intersection maths off the main thread, and nothing runs per frame. Each
 * observer disconnects after it has fired once, because a section that fades
 * out again as you scroll back up is a gimmick, not a reveal.
 *
 * Adding `ex-reveal-in` also drives the rules and line art inside it (see the
 * Motion block in index.css), so one wrapper animates a whole section in
 * sequence without any child needing to know about it.
 */
export default function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: React.ReactNode;
  /** Milliseconds to stagger this item behind its neighbours. */
  delay?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || shown) return;

    // Anybody who has turned motion down, and any browser without the
    // observer, gets the content immediately rather than a blank panel.
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      // Fires a little before the element is fully on screen, so the motion
      // has finished by the time it is being read.
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [shown]);

  return (
    <div
      ref={ref}
      className={cn('ex-reveal', shown && 'ex-reveal-in', className)}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  );
}
