import { useState } from 'react';
import Tilt from './Tilt';
import { STATE_DISPLAY, cn } from '../lib/format';
import type { ResponseState } from '../types';

/**
 * The masthead's interactive 3D composition: shows how easy and fast Examine
 * is to use without technical jargon or dummy questions.
 *
 * Tilt drives smooth pointer parallax across distinct translateZ planes:
 * stacked paper sheets behind, a three-step summary sheet in the middle, and
 * three tactile proof badges framing the corners without obscuring text.
 */

type StepKey = 'write' | 'share' | 'results';

interface WorkflowStep {
  key: StepKey;
  number: string;
  title: string;
  summary: string;
  badge: string;
}

const WORKFLOW_STEPS: WorkflowStep[] = [
  {
    key: 'write',
    number: '01',
    title: 'Write it in minutes',
    summary: 'Everything on one clean page — no setup wizards.',
    badge: 'Simple',
  },
  {
    key: 'share',
    number: '02',
    title: 'Share one short link',
    summary: 'Candidates type their name and begin right away.',
    badge: 'No sign-ups',
  },
  {
    key: 'results',
    number: '03',
    title: 'Marks ready instantly',
    summary: 'Every paper is scored the moment they finish.',
    badge: 'No spreadsheets',
  },
];

const MINI_GRID: ResponseState[][] = [
  ['correct', 'correct', 'partial', 'correct'],
  ['correct', 'incorrect', 'correct', 'correct'],
  ['pending', 'correct', 'correct', 'correct'],
];

/** A layer positioned at a fixed depth in 3D space. */
function Layer({
  z,
  className = '',
  children,
}: {
  z: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn('absolute', className)}
      style={{ transform: `translateZ(${z}px)`, transformStyle: 'preserve-3d' }}
    >
      {children}
    </div>
  );
}

export default function ExamScene() {
  const [selectedKey, setSelectedKey] = useState<StepKey>('write');
  const [hoveredKey, setHoveredKey] = useState<StepKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [litCell, setLitCell] = useState<{ row: number; col: number } | null>(null);

  const activeKey = hoveredKey ?? selectedKey;

  async function copySampleLink() {
    try {
      await navigator.clipboard.writeText('https://examine.app/python-quiz-k7m2');
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <figure
      className="m-0"
      aria-label="How Examine works: write in minutes, share one link, get instant marks"
    >
      <Tilt max={6} restX={3.2} restY={-6.5} sceneClassName="ex-scene-hero">
        <div
          className="ex-stage relative mx-auto aspect-[10/9] w-full max-w-[490px]"
          style={{ transformStyle: 'preserve-3d' }}
        >
          {/* Desk shadow responding subtly to tilt. */}
          <span className="ex-shadow-pool ex-shadow-reactive" aria-hidden="true" />

          {/* Stacked paper sheets beneath the main sheet. */}
          <Layer z={-56} className="inset-[5%_7%_6%_9%]">
            <div className="ex-stage-item ex-stage-delay-1 h-full w-full rotate-[3deg] border border-line bg-soft" />
          </Layer>
          <Layer z={-28} className="inset-[3.5%_9%_7%_6.5%]">
            <div className="ex-stage-item ex-stage-delay-2 h-full w-full rotate-[1.4deg] border border-line bg-white" />
          </Layer>

          {/* Main sheet: kept clear at the corners so floating badges frame it
              rather than overlapping its text. */}
          <Layer z={0} className="inset-[2%_12%_9%_4%]">
            <div
              className="ex-stage-item ex-stage-delay-2 flex h-full w-full flex-col border border-line bg-white shadow-lift"
              style={{ transformStyle: 'preserve-3d' }}
            >
              {/* Clean top bar */}
              <div className="flex items-center justify-between border-b border-line bg-soft px-4 py-2.5 pr-12 sm:pr-14">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="grid h-4 w-4 place-items-center rounded-[2px] bg-brand"
                  >
                    <span className="block h-[2px] w-2 bg-accent" />
                  </span>
                  <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                    Ready in minutes
                  </span>
                </span>

                <button
                  type="button"
                  onClick={copySampleLink}
                  title="Copy sample link"
                  className={cn(
                    'rounded-sm border px-2 py-0.5 font-mono text-[11px] transition-colors',
                    copied
                      ? 'border-green/40 bg-green/10 text-green'
                      : 'border-line bg-white text-ink hover:border-accent/60 hover:text-accent-ink',
                  )}
                >
                  {copied ? '✓ Copied' : '/python-quiz-k7m2'}
                </button>
              </div>

              {/* Three clear, interactive steps */}
              <div
                className="flex flex-1 flex-col justify-center gap-2.5 px-4 pb-12 pt-4 sm:px-5 sm:pb-14"
                style={{ transformStyle: 'preserve-3d' }}
              >
                {WORKFLOW_STEPS.map((step) => {
                  const isActive = activeKey === step.key;
                  return (
                    <button
                      key={step.key}
                      type="button"
                      onMouseEnter={() => setHoveredKey(step.key)}
                      onMouseLeave={() => setHoveredKey(null)}
                      onFocus={() => setSelectedKey(step.key)}
                      onClick={() => setSelectedKey(step.key)}
                      aria-pressed={selectedKey === step.key}
                      className={cn(
                        'ex-attr-tile group flex items-start justify-between gap-3 border px-3.5 py-2.5 text-left',
                        isActive
                          ? 'ex-attr-tile-active border-accent/60 bg-accent-tint/55'
                          : 'border-line bg-white hover:border-accent/45',
                      )}
                    >
                      <div className="flex min-w-0 items-baseline gap-2.5">
                        <span
                          className={cn(
                            'font-serif text-[13px] leading-none transition-colors',
                            isActive ? 'text-accent-ink' : 'text-muted',
                          )}
                        >
                          {step.number}
                        </span>
                        <div className="min-w-0">
                          <span className="block font-serif text-[15px] leading-snug text-ink">
                            {step.title}
                          </span>
                          <span className="mt-0.5 block text-[11px] leading-snug text-muted">
                            {step.summary}
                          </span>
                        </div>
                      </div>

                      <span
                        className={cn(
                          'mt-0.5 shrink-0 rounded-sm border px-1.5 py-0.5 font-sans text-[9px] font-semibold uppercase tracking-[0.08em] transition-colors',
                          isActive
                            ? 'border-accent/40 bg-white text-accent-ink'
                            : 'border-line bg-soft text-muted',
                        )}
                      >
                        {step.badge}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </Layer>

          {/* Top-right medallion: framed in the upper-right margin. */}
          <Layer z={76} className="right-0 top-[5%]">
            <button
              type="button"
              onMouseEnter={() => setHoveredKey('results')}
              onMouseLeave={() => setHoveredKey(null)}
              onClick={() => setSelectedKey('results')}
              className="ex-stage-item ex-stage-delay-3 ex-satellite relative grid h-[86px] w-[86px] place-items-center rounded-full border border-line bg-white shadow-pop"
              aria-label="94 percent marked automatically"
            >
              <svg
                viewBox="0 0 100 100"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              >
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  strokeWidth="5"
                  className="stroke-line"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  fill="none"
                  strokeWidth="5"
                  strokeLinecap="round"
                  pathLength="100"
                  className="ex-ring-progress stroke-accent"
                />
              </svg>
              <span className="text-center">
                <span className="block font-serif text-[22px] leading-none text-ink">
                  94
                </span>
                <span className="mt-0.5 block font-sans text-[8px] font-semibold uppercase tracking-[0.14em] text-muted">
                  marked
                </span>
              </span>
            </button>
          </Layer>

          {/* Mid-right seal: positioned on the lower-right edge, clear of the
              cards inside the sheet. */}
          <Layer z={94} className="bottom-[12%] right-0">
            <button
              type="button"
              onMouseEnter={() => setHoveredKey('share')}
              onMouseLeave={() => setHoveredKey(null)}
              onClick={() => setSelectedKey('share')}
              className="ex-stage-item ex-stage-delay-5 ex-satellite flex items-center gap-2 rounded-full border border-brand bg-brand px-3.5 py-2 shadow-pop"
            >
              <span className="font-serif text-[15px] leading-none text-accent">0</span>
              <span className="font-sans text-[10px] font-semibold uppercase tracking-[0.12em] text-white">
                logins needed
              </span>
            </button>
          </Layer>

          {/* Lower-left card: sits in the reserved lower-left corner space. */}
          <Layer z={56} className="bottom-0 left-0">
            <div
              className="ex-stage-item ex-stage-delay-4 ex-satellite border border-line bg-white px-3.5 py-2.5 shadow-pop"
              onMouseLeave={() => {
                setLitCell(null);
                setHoveredKey(null);
              }}
              onMouseEnter={() => setHoveredKey('results')}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-sans text-[9px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Marked as they land
                </span>
                <span className="font-mono text-[9px] text-accent-ink">
                  {litCell
                    ? STATE_DISPLAY[MINI_GRID[litCell.row][litCell.col]].label
                    : 'Instant'}
                </span>
              </div>
              <div className="mt-2 space-y-1">
                {MINI_GRID.map((row, rowIndex) => (
                  <div key={rowIndex} className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        'block h-[6px] w-[28px] rounded-sm transition-colors',
                        litCell?.row === rowIndex ? 'bg-accent/50' : 'bg-line',
                      )}
                    />
                    {row.map((state, colIndex) => {
                      const display = STATE_DISPLAY[state];
                      const isLit =
                        litCell?.row === rowIndex || litCell?.col === colIndex;
                      return (
                        <span
                          key={colIndex}
                          onMouseEnter={() => setLitCell({ row: rowIndex, col: colIndex })}
                          className={cn(
                            'grid h-4 w-4 cursor-default place-items-center rounded-[2px] border text-[11px] transition-colors',
                            isLit
                              ? 'border-accent/40 bg-accent-tint'
                              : 'border-transparent',
                            display.className,
                          )}
                        >
                          {display.glyph}
                        </span>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </Layer>
        </div>
      </Tilt>
    </figure>
  );
}
