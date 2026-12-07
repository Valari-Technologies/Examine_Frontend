import { useEffect, useRef, useState } from 'react';
import { cn } from '../lib/format';

/**
 * Small building blocks.
 *
 * Each one is a thin wrapper over the .ex-* classes in index.css, so a restyle
 * happens in the stylesheet and not in here. Props stay minimal on purpose:
 * anything that needs a one-off tweak takes a className.
 */

export function Panel({
  title,
  subtitle,
  action,
  children,
  className = '',
  bodyClassName = 'ex-panel-body',
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn('ex-panel', className)}>
      {title !== undefined && (
        <header className="ex-panel-head justify-between">
          <div className="min-w-0">
            <div className="truncate">{title}</div>
            {subtitle && (
              <div className="mt-1 font-sans text-[11px] normal-case tracking-normal text-muted">
              {subtitle}
            </div>
            )}
          </div>
          {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className = '',
}: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  error?: string | null;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="ex-label" htmlFor={htmlFor}>
          {label}
        </label>
      )}
      {children}
      {hint && !error && <p className="ex-hint">{hint}</p>}
      {error && <p className="ex-error">{error}</p>}
    </div>
  );
}

/**
 * A labelled checkbox. The settings tab is mostly these, so the whole row is
 * the hit target and it tints on hover — a 16px box is a mean thing to aim at.
 */
export function Check({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: React.ReactNode;
  hint?: React.ReactNode;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn(
        'flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 transition-colors',
        disabled ? 'cursor-not-allowed opacity-60' : 'hover:bg-soft',
      )}
    >
      <input
        type="checkbox"
        className="ex-checkbox mt-0.5"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="text-[14px]">
        <span className="font-medium">{label}</span>
        {hint && <span className="mt-0.5 block text-[12px] font-normal text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Alert({
  kind = 'info',
  children,
  className = '',
}: {
  kind?: 'error' | 'warn' | 'ok' | 'info';
  children: React.ReactNode;
  className?: string;
}) {
  const map = {
    error: 'ex-alert-error',
    warn: 'ex-alert-warn',
    ok: 'ex-alert-ok',
    info: 'ex-alert-info',
  } as const;
  return <div className={cn(map[kind], className)}>{children}</div>;
}

/** Draft / Open / Closed, as a pill with a status dot. */
export function StatusBadge({ status }: { status: 'draft' | 'published' | 'closed' }) {
  const map = {
    draft: { label: 'Draft', className: 'ex-badge-neutral', dot: 'bg-faint' },
    published: { label: 'Open', className: 'ex-badge-ok', dot: 'bg-green' },
    closed: { label: 'Closed', className: 'ex-badge-danger', dot: 'bg-red' },
  } as const;
  const entry = map[status];
  return (
    <span className={entry.className}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', entry.dot)} />
      {entry.label}
    </span>
  );
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-12" role="status">
      <span
        aria-hidden="true"
        className="h-5 w-5 animate-spin rounded-full border border-line border-t-brand"
      />
      <p className="font-sans text-[11px] uppercase tracking-[0.1em] text-muted">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  children,
  icon,
}: {
  title: string;
  children?: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="animate-fade px-4 py-14 text-center">
      <div
        aria-hidden="true"
        className="mx-auto mb-4 grid h-10 w-10 place-items-center rounded-sm border border-line bg-soft font-serif text-[16px] text-accent-ink"
      >
        {icon ?? '—'}
      </div>
      <h3 className="text-[18px]">{title}</h3>
      {children && (
        <div className="mx-auto mt-1.5 max-w-prose text-[13px] text-muted">{children}</div>
      )}
    </div>
  );
}

/** A statistic in the results stats bar. */
export function Stat({
  label,
  value,
  tone = 'ink',
}: {
  label: string;
  value: React.ReactNode;
  tone?: 'ink' | 'brand' | 'green' | 'red' | 'amber';
}) {
  const tones = {
    ink: 'text-ink',
    brand: 'text-brand',
    green: 'text-green',
    red: 'text-red',
    amber: 'text-amber',
  } as const;
  return (
    <div className="px-4 py-3">
      <div className="font-sans text-[10px] font-semibold uppercase tracking-[0.1em] text-muted">
        {label}
      </div>
      <div className={cn('mt-1.5 font-serif text-[24px] leading-none', tones[tone])}>
        {value}
      </div>
    </div>
  );
}

/**
 * The heading above a narrow single-form page: build, sign in, password gate.
 * A brass rule, a letterspaced label and a serif title — the same opening as
 * every section of the landing page, so a 440px column still reads as part of
 * the same publication.
 */
export function FormHeader({
  title,
  label = 'Examine',
  children,
}: {
  title: React.ReactNode;
  label?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="animate-rise mb-8 text-center">
      <hr className="ex-rule mx-auto" />
      <p className="ex-eyebrow mt-4">{label}</p>
      <h1 className="ex-display mt-3 text-[28px]">{title}</h1>
      {children && (
        <p className="mx-auto mt-3 max-w-prose text-[14px] leading-relaxed text-muted">
          {children}
        </p>
      )}
    </header>
  );
}

/**
 * A horizontal meter. Used for a score and for per-question percent correct,
 * where a number alone makes you do the comparing yourself.
 */
export function Meter({
  percent,
  tone = 'brand',
  className = '',
}: {
  percent: number;
  tone?: 'brand' | 'green' | 'red' | 'amber';
  className?: string;
}) {
  const tones = {
    brand: 'bg-brand',
    green: 'bg-green',
    red: 'bg-red',
    amber: 'bg-amber',
  } as const;
  const width = Math.max(0, Math.min(100, percent));
  return (
    <div className={cn('h-[3px] w-full overflow-hidden bg-line', className)} role="presentation">
      <div
        className={cn('h-full transition-[width] duration-700', tones[tone])}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}

const openModals: symbol[] = [];

/**
 * A window over the page. Closes on Escape or a click on the backdrop, and
 * stops the page behind it from scrolling while open. The children supply
 * their own card (usually a Panel), so the modal is just the overlay.
 */
export function Modal({
  onClose,
  children,
  size = 'lg',
  label,
}: {
  onClose: () => void;
  children: React.ReactNode;
  size?: 'md' | 'lg' | 'xl';
  label?: string;
}) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    // Windows can stack (an editor over the bank); Escape closes the top one.
    const id = Symbol('modal');
    openModals.push(id);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && openModals[openModals.length - 1] === id) {
        event.stopPropagation();
        closeRef.current();
      }
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
      openModals.splice(openModals.indexOf(id), 1);
    };
  }, []);

  const width = { md: 'max-w-lg', lg: 'max-w-3xl', xl: 'max-w-6xl' }[size];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink/40 p-4 backdrop-blur-sm sm:p-8"
      role="dialog"
      aria-modal="true"
      aria-label={label}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className={cn('ex-panel-enter w-full', width)}>{children}</div>
    </div>
  );
}

/** A yes/no question asked in the page rather than with window.confirm. */
export function ConfirmModal({
  title,
  children,
  confirmLabel = 'Delete',
  danger = true,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: React.ReactNode;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal onClose={onCancel} size="md" label={title}>
      <Panel title={title}>
        <div className="text-[14px]">{children}</div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="ex-btn-default" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={danger ? 'ex-btn-danger' : 'ex-btn-primary'}
            onClick={onConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </Panel>
    </Modal>
  );
}

/** Ask for one line of text in the page rather than with window.prompt. */
export function PromptModal({
  title,
  initial = '',
  confirmLabel = 'Save',
  placeholder,
  onSubmit,
  onCancel,
}: {
  title: string;
  initial?: string;
  confirmLabel?: string;
  placeholder?: string;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <Modal onClose={onCancel} size="md" label={title}>
      <Panel title={title}>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (value.trim()) onSubmit(value.trim());
          }}
        >
          <input
            className="ex-input"
            value={value}
            maxLength={255}
            placeholder={placeholder}
            autoFocus
            onChange={(event) => setValue(event.target.value)}
            aria-label={title}
          />
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" className="ex-btn-default" onClick={onCancel}>
              Cancel
            </button>
            <button type="submit" className="ex-btn-primary" disabled={!value.trim()}>
              {confirmLabel}
            </button>
          </div>
        </form>
      </Panel>
    </Modal>
  );
}
