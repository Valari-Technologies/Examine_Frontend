import { useEffect, useRef } from 'react';
import { cn } from '../lib/format';

/**
 * Tilts its children in 3D as the pointer crosses them.
 *
 * Uses a damped requestAnimationFrame loop writing directly to CSS custom
 * properties (`--ex-rx`, `--ex-ry`, `--ex-px`, `--ex-py`) without React
 * re-renders or competing CSS transform transitions, so pointer tracking feels
 * physical and settles smoothly back to its resting angle on leave.
 *
 * Disabled on coarse pointers and when reduced motion is requested, while
 * keeping the static resting angle so layered Z-depth still reads.
 */
export default function Tilt({
  children,
  max = 6,
  restX = 0,
  restY = 0,
  className = '',
  sceneClassName = '',
}: {
  children: React.ReactNode;
  /** Largest rotation delta in degrees from the resting angle. */
  max?: number;
  /** Resting X rotation in degrees. */
  restX?: number;
  /** Resting Y rotation in degrees. */
  restY?: number;
  className?: string;
  sceneClassName?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    function write(rx: number, ry: number, px: number, py: number) {
      node!.style.setProperty('--ex-rx', `${rx.toFixed(3)}deg`);
      node!.style.setProperty('--ex-ry', `${ry.toFixed(3)}deg`);
      node!.style.setProperty('--ex-px', px.toFixed(3));
      node!.style.setProperty('--ex-py', py.toFixed(3));
    }

    write(restX, restY, 0, 0);

    const media = window.matchMedia?.bind(window);
    const reduced = media?.('(prefers-reduced-motion: reduce)').matches;
    const coarse = media?.('(pointer: coarse)').matches;
    if (reduced || coarse) return;

    let curRx = restX;
    let curRy = restY;
    let curPx = 0;
    let curPy = 0;

    let targetRx = restX;
    let targetRy = restY;
    let targetPx = 0;
    let targetPy = 0;

    let frame = 0;

    function step() {
      const ease = 0.14;
      curRx += (targetRx - curRx) * ease;
      curRy += (targetRy - curRy) * ease;
      curPx += (targetPx - curPx) * ease;
      curPy += (targetPy - curPy) * ease;

      write(curRx, curRy, curPx, curPy);

      const settled =
        Math.abs(targetRx - curRx) < 0.01 &&
        Math.abs(targetRy - curRy) < 0.01 &&
        Math.abs(targetPx - curPx) < 0.005 &&
        Math.abs(targetPy - curPy) < 0.005;

      if (settled) {
        write(targetRx, targetRy, targetPx, targetPy);
        frame = 0;
        return;
      }

      frame = requestAnimationFrame(step);
    }

    function ensureAnimating() {
      if (!frame) {
        frame = requestAnimationFrame(step);
      }
    }

    function onMove(event: PointerEvent) {
      const rect = node!.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      // Normalized -1 .. 1 around centre, clamped for safety.
      const nx = Math.max(-1, Math.min(1, ((event.clientX - rect.left) / rect.width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, ((event.clientY - rect.top) / rect.height - 0.5) * 2));

      targetRx = restX - ny * max;
      targetRy = restY + nx * max;
      targetPx = nx;
      targetPy = ny;
      ensureAnimating();
    }

    function onLeave() {
      targetRx = restX;
      targetRy = restY;
      targetPx = 0;
      targetPy = 0;
      ensureAnimating();
    }

    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerleave', onLeave);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      node.removeEventListener('pointermove', onMove);
      node.removeEventListener('pointerleave', onLeave);
    };
  }, [max, restX, restY]);

  return (
    <div className={cn('ex-scene', sceneClassName)}>
      <div ref={ref} className={cn('ex-tilt', className)}>
        {children}
      </div>
    </div>
  );
}
