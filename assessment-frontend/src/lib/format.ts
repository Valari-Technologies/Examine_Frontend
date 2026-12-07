import type { ResponseState } from '../types';

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

/** "3m 42s" — durations here are minutes, never hours. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return '—';
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 60) return rest ? `${minutes}m ${rest}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

/** mm:ss, for the countdown clock. */
export function formatClock(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Trailing zeros off: "1.00" reads better as "1". */
export function tidyNumber(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '0';
  const n = typeof value === 'string' ? Number(value) : value;
  if (Number.isNaN(n)) return String(value);
  return String(Math.round(n * 100) / 100);
}

export function formatPercent(value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  return `${tidyNumber(value)}%`;
}

/**
 * The results-grid icon set.
 *
 * Glyphs rather than an icon font: they survive printing, copy-paste into a
 * spreadsheet, and a screen reader reading the title attribute.
 */
export const STATE_DISPLAY: Record<ResponseState, { glyph: string; label: string; className: string }> = {
  correct: { glyph: '✓', label: 'Correct', className: 'text-green' },
  partial: { glyph: '◐', label: 'Partially correct', className: 'text-amber' },
  incorrect: { glyph: '✕', label: 'Incorrect', className: 'text-red' },
  pending: { glyph: '?', label: 'Pending manual grade', className: 'text-amber' },
  answered: { glyph: '★', label: 'Answered (ungraded)', className: 'text-blue' },
  blank: { glyph: '∅', label: 'Left blank', className: 'text-muted' },
  not_seen: { glyph: '·', label: 'Not seen', className: 'text-faint' },
};

export function stateDisplay(state: ResponseState) {
  return STATE_DISPLAY[state] ?? STATE_DISPLAY.not_seen;
}
