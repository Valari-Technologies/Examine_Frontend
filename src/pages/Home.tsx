import { Link } from 'react-router-dom';
import { ComposeArt, DistributeArt, MarkArt, Swash } from '../components/Illustrations';
import ExamScene from '../components/ExamScene';
import Layout from '../components/Layout';
import Reveal from '../components/Reveal';

/**
 * The landing page.
 *
 * It argues one idea — an exam is a document, not a form — and shows the
 * product rather than a quiz via an interactive 3D overview in the masthead
 * (ExamScene).
 *
 * Structured as a printed prospectus (masthead, idea, statement, register,
 * colophon) on hairline rules, with line art rather than stock photography:
 * nothing to download, nothing to go missing, and it inherits the palette.
 * Below-the-fold sections arrive on scroll through Reveal.
 */

const PILLARS = [
  {
    art: ComposeArt,
    title: 'Compose, not configure',
    body: 'Every question on one page, written and reordered in place. No wizard, no nine-step setup, nothing to name before you have written anything.',
  },
  {
    art: DistributeArt,
    title: 'One address, no accounts',
    body: 'Your paper lives at a short link named after it. Candidates open it, type their name, and begin — no sign-up, no app, no invitation email.',
  },
  {
    art: MarkArt,
    title: 'Marked before they leave',
    body: 'Scored the moment a paper is submitted. Only the essays wait for you, and they are queued on one page with the points box beside each answer.',
  },
];

const REGISTER = [
  {
    term: 'Question types',
    body: 'Multiple choice (one answer or several), true/false, fill in the blank, and essay. Any question can be left ungraded to record an answer without scoring it.',
  },
  {
    term: 'Access',
    body: 'Open to anyone holding the link, or closed behind a passcode. Ask for a name, an identifier, both or neither. Cap attempts per candidate, and schedule when the paper opens and closes.',
  },
  {
    term: 'Sitting',
    body: 'One question per page or the whole paper at once. Shuffle the order, the choices, or both, per candidate. A server-enforced time limit. Answers save as they are written, so a closed browser costs nothing.',
  },
  {
    term: 'Marking',
    body: 'Automatic, with optional partial credit on choose-many. Override any mark by hand and leave a comment on the answer. Set a pass mark with your own wording for a pass and a fail.',
  },
  {
    term: 'Results',
    body: 'Mean, highest and lowest; time taken; the distribution; the percentage correct for every question; and a grid of every answer by every candidate.',
  },
  {
    term: 'Disclosure',
    body: 'You decide what a candidate sees afterwards: the mark, their answers, whether each was right, the correct answer, your explanation. All of it, none of it, or anything between.',
  },
];

/* ------------------------------------------------------------------ */
/* The page                                                           */
/* ------------------------------------------------------------------ */

export default function Home() {
  return (
    <Layout>
      {/* ---------------------------------------------------------------- */}
      {/* Signature — the wordmark and the promise, before anything else    */}
      {/* ---------------------------------------------------------------- */}
      <section className="ex-hero-in pb-12 pt-10 text-center sm:pt-16">
        <h1 className="cursor-default select-none font-serif text-[72px] font-light italic leading-none tracking-[-0.02em] text-ink sm:text-[120px] lg:text-[148px]">
          Examine<span className="not-italic text-accent">.</span>
        </h1>
        <div className="ex-hero-step ex-hero-step-2 mx-auto mt-8 flex max-w-xl items-center gap-5">
          <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-r from-transparent to-line" />
          <p className="whitespace-nowrap font-sans text-[11px] font-medium uppercase tracking-[0.32em] text-muted sm:text-[12px]">
            No account needed to sit an exam
          </p>
          <span aria-hidden="true" className="h-px flex-1 bg-gradient-to-l from-transparent to-line" />
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Masthead — the claim, and the interactive 3D attributes folio    */}
      {/* ---------------------------------------------------------------- */}
      <section className="grid items-center gap-12 border-t border-line pb-16 pt-12 lg:grid-cols-[1.02fr_1fr] lg:gap-16 lg:pt-14">
        <div className="ex-hero-in">
          <hr className="ex-rule ex-rule-draw" />
          <p className="ex-eyebrow ex-hero-step ex-hero-step-1 mt-5">
            Examination software
          </p>

          <h2 className="ex-display ex-hero-step ex-hero-step-2 mt-5 text-[38px] sm:text-[48px]">
            You write the paper.
            <br />
            Examine does{' '}
            <span className="relative inline-block whitespace-nowrap">
              the clerical half
              <Swash className="ex-swash" />
            </span>
            .
          </h2>

          <p className="ex-lede ex-hero-step ex-hero-step-3 mt-7 max-w-prose">
            Compose an exam like a document, publish it at a link named after it, and have
            every paper marked before the last candidate has closed the tab. They never
            sign in. You never chase a spreadsheet.
          </p>

          <div className="ex-hero-step ex-hero-step-4 mt-9 flex flex-wrap items-center gap-4">
            <Link to="/build" className="ex-btn-primary ex-btn-lg">
              Build an examination
            </Link>
            <a
              href="#the-idea"
              className="font-sans text-[13px] text-muted no-underline hover:text-ink hover:underline"
            >
              Or read the thinking first
            </a>
          </div>
        </div>

        {/* Interactive 3D product attributes folio: six-digit address, zero
            logins, server-enforced clock, and live marks ledger. */}
        <div className="ex-hero-in">
          <ExamScene />
          <p className="ex-hero-step ex-hero-step-4 mt-8 text-center font-sans text-[11px] uppercase tracking-[0.1em] text-muted">
            One paper · one address · marked as it lands
          </p>
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* The idea                                                         */}
      {/* ---------------------------------------------------------------- */}
      <section id="the-idea" className="scroll-mt-24 border-t border-line py-16">
        <Reveal className="text-center">
          <hr className="ex-rule ex-rule-draw mx-auto" />
          <p className="ex-eyebrow mt-4">The idea</p>
          <h2 className="ex-display mt-3 text-[32px] sm:text-[38px]">
            An exam is a document, not a form.
          </h2>
          <p className="ex-lede mx-auto mt-5 max-w-prose">
            Most assessment software starts from the database and asks you to fill it in.
            Examine starts from the paper. You write it; the clerical half — sending it
            out, timing it, marking it, tabulating it — is ours.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {PILLARS.map((pillar, index) => (
            <Reveal key={pillar.title} delay={index * 90} className="h-full">
              <article className="ex-pillar ex-pillar-lift group h-full">
                <pillar.art className="ex-pop-hover h-20 w-24" />
                <h3 className="mt-5 text-[18px]">{pillar.title}</h3>
                <p className="mt-2 text-[14px] leading-[1.7] text-muted">
                  {pillar.body}
                </p>
              </article>
            </Reveal>
          ))}
        </div>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Statement                                                        */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-t border-line py-16 text-center">
        <Reveal>
          <hr className="ex-rule ex-rule-draw mx-auto" />
          <blockquote className="mx-auto mt-6 max-w-[720px]">
            <p className="ex-display text-[26px] italic sm:text-[32px]">
              “A test is a question asked well. Everything after that is clerical — so we
              did the clerical part.”
            </p>
          </blockquote>
          <p className="mt-6 font-sans text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
            The premise of Examine
          </p>
        </Reveal>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Register                                                         */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-t border-line py-16">
        <Reveal className="text-center">
          <hr className="ex-rule ex-rule-draw mx-auto" />
          <p className="ex-eyebrow mt-4">The register</p>
          <h2 className="ex-display mt-3 text-[32px]">
            Everything included, set out plainly.
          </h2>
        </Reveal>

        <dl className="mx-auto mt-10 max-w-[840px]">
          {REGISTER.map((entry, index) => (
            <Reveal key={entry.term} delay={index * 60}>
              <div className="ex-entry">
                <dt className="ex-entry-term pt-0.5">{entry.term}</dt>
                <dd className="text-[15px] leading-[1.7]">{entry.body}</dd>
              </div>
            </Reveal>
          ))}
        </dl>
      </section>

      {/* ---------------------------------------------------------------- */}
      {/* Colophon                                                         */}
      {/* ---------------------------------------------------------------- */}
      <section className="border-t border-line py-16 text-center">
        <Reveal>
          <hr className="ex-rule ex-rule-draw mx-auto" />
          <h2 className="ex-display mt-5 text-[32px]">
            An account for you. None for them.
          </h2>
          <p className="mx-auto mt-4 max-w-prose text-[15px] leading-[1.7] text-muted">
            Setting an exam takes an account, so every paper you write belongs to you and
            waits on your dashboard. Sitting one takes nothing at all — your candidates
            open a link and begin.
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <Link to="/build" className="ex-btn-primary ex-btn-lg">
              Build an examination
            </Link>
            <Link to="/register" className="ex-btn-default ex-btn-lg">
              Open an account
            </Link>
          </div>
        </Reveal>
      </section>
    </Layout>
  );
}
