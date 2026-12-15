import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { clearSession, hasSession } from '../api/client';

/**
 * The site chrome.
 *
 * A masthead rather than an app bar: the serif wordmark on the left, sections
 * set in letterspaced small caps, and a single hairline under the lot. Under
 * 768px the sections collapse behind a toggle so the one button that matters
 * keeps its place.
 */

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex cursor-default select-none items-baseline gap-2.5 caret-transparent ${className}`}>
      {/* The monogram: an ink square with a serif E, the same mark as the
          favicon, so the tab and the page agree. */}
      <svg
        aria-hidden="true"
        viewBox="0 0 32 32"
        className="h-[22px] w-[22px] shrink-0 translate-y-[2px]"
      >
        <rect width="32" height="32" rx="3" className="fill-brand" />
        <g className="fill-page">
          <rect x="10" y="8" width="3" height="16" />
          <rect x="10" y="8" width="12" height="3" />
          <rect x="10" y="14.5" width="9" height="3" />
        </g>
        <rect x="10" y="21" width="12" height="3" className="fill-accent" />
      </svg>
      <span className="font-serif tracking-[0.01em] text-ink">Examine</span>
    </span>
  );
}

const LINKS = [
  { to: '/features', label: 'Features' },
  { to: '/pricing', label: 'Pricing' },
  { to: '/faqs', label: 'FAQs' },
];

export function SiteHeader() {
  const signedIn = hasSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);

  function signOut() {
    clearSession();
    setOpen(false);
    navigate('/');
  }

  const sectionLinks = LINKS.map((link) => (
    <Link
      key={link.to}
      to={link.to}
      onClick={() => setOpen(false)}
      className={`border-b-2 py-1 font-sans text-[11px] font-semibold uppercase tracking-[0.1em] no-underline transition-colors hover:no-underline ${
        pathname === link.to
          ? 'border-accent text-ink'
          : 'border-transparent text-muted hover:text-ink'
      }`}
    >
      {link.label}
    </Link>
  ));

  const actions = (
    <>
      {signedIn ? (
        <>
          <Link to="/dashboard" onClick={() => setOpen(false)} className="ex-btn-default ex-btn-sm">
            My Exams
          </Link>
          <button type="button" onClick={signOut} className="ex-btn-ghost ex-btn-sm">
            Sign Out
          </button>
        </>
      ) : (
        <Link to="/login" onClick={() => setOpen(false)} className="ex-btn-ghost ex-btn-sm">
          Sign In
        </Link>
      )}
      <Link to="/build" onClick={() => setOpen(false)} className="ex-btn-primary ex-btn-sm">
        New Exam
      </Link>
    </>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-page/90 backdrop-blur">
      <div className="mx-auto flex max-w-content items-center gap-8 px-4 py-3.5">
        <Link to="/" className="no-underline hover:no-underline">
          <Logo className="text-[18px]" />
        </Link>

        <nav className="hidden items-center gap-7 md:flex">{sectionLinks}</nav>

        <div className="ml-auto hidden items-center gap-3 md:flex">{actions}</div>

        <button
          type="button"
          aria-expanded={open}
          aria-label="Menu"
          onClick={() => setOpen(!open)}
          className="ex-btn-default ex-btn-sm ml-auto md:hidden"
        >
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor">
            {open ? (
              <path d="M6 6l12 12M18 6L6 18" strokeWidth="1.75" strokeLinecap="round" />
            ) : (
              <path d="M4 7h16M4 12h16M4 17h16" strokeWidth="1.75" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </div>

      {open && (
        <div className="animate-fade border-t border-line bg-page px-4 py-4 md:hidden">
          <nav className="flex flex-col items-start gap-3">{sectionLinks}</nav>
          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            {actions}
          </div>
        </div>
      )}
    </header>
  );
}

const FOOTER_GROUPS = [
  {
    title: 'The product',
    links: [
      { to: '/features', label: 'Features' },
      { to: '/pricing', label: 'Pricing' },
      { to: '/build', label: 'Build an exam' },
    ],
  },
  {
    title: 'Your account',
    links: [
      { to: '/login', label: 'Sign in' },
      { to: '/register', label: 'Open an account' },
      { to: '/dashboard', label: 'My exams' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-line bg-page">
      <div className="mx-auto max-w-content px-4 py-12">
        <div className="grid gap-10 sm:grid-cols-3">
          <div className="lg:pr-8">
            <Logo className="text-[17px]" />
            <p className="mt-4 max-w-[28ch] text-[13px] leading-relaxed text-muted">
              Examination software. Set the paper, send one link, read the results.
            </p>
          </div>

          {FOOTER_GROUPS.map((group) => (
            <div key={group.title}>
              <h3 className="font-sans text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
                {group.title}
              </h3>
              <ul className="mt-4 space-y-2.5">
                {group.links.map((link) => (
                  <li key={`${group.title}-${link.to}`}>
                    <Link
                      to={link.to}
                      className="text-[13px] text-ink no-underline hover:text-brand hover:underline"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="relative mt-12 overflow-hidden rounded-2xl bg-gradient-to-br from-brand via-brand to-brand-dark px-8 py-10 text-white shadow-lift sm:px-12">
          {/* Soft glows and a giant watermark of the wordmark give the band depth. */}
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent/30 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-white/10 blur-3xl" />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-10 right-4 select-none font-serif text-[140px] leading-none text-white/[0.05] sm:text-[180px]"
          >
            Examine
          </span>

          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <p className="cursor-default select-none font-serif text-[40px] leading-none tracking-tight sm:text-[52px]">
              Examine<span className="text-accent">.</span>
            </p>
            <p className="inline-flex items-center gap-3 rounded-full border border-white/25 bg-white/10 py-2.5 pl-2.5 pr-5 font-sans text-[12px] font-semibold uppercase tracking-[0.16em] backdrop-blur-sm">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-accent text-[13px] text-white">
                ✓
              </span>
              No account needed to sit an exam
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

/** Standard page frame: masthead, centred column, footer. */
export default function Layout({
  children,
  width = 'content',
}: {
  children: React.ReactNode;
  width?: 'content' | 'narrow';
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <SiteHeader />
      <main
        className={`mx-auto w-full flex-1 px-4 py-10 sm:py-12 ${
          width === 'narrow' ? 'max-w-narrow' : 'max-w-content'
        }`}
      >
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
