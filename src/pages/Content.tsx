import { Link } from 'react-router-dom';
import Layout from '../components/Layout';
import Reveal from '../components/Reveal';
import { Panel } from '../components/ui';

/**
 * The three static pages: Features, Pricing, FAQs.
 *
 * Each opens with the same centred eyebrow-and-title block, so moving between
 * them feels like one site rather than three pages written on different days.
 */

function PageHead({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="ex-reveal ex-reveal-in pb-4 text-center">
      <hr className="ex-rule ex-rule-draw mx-auto" />
      <p className="ex-eyebrow mt-4">{eyebrow}</p>
      <h1 className="ex-display mt-3 text-[34px]">{title}</h1>
      {children && <p className="ex-lede mx-auto mt-4 max-w-prose">{children}</p>}
    </header>
  );
}

const GRADED_TYPES = [
  'Multiple choice (choose one)',
  'Multiple choice (choose many)',
  'True/False',
  'Fill in the blank',
  'Essay (graded by hand)',
];

export function Features() {
  return (
    <Layout>
      <PageHead eyebrow="Features" title="Everything an examination needs">
        Set out in full, with nothing important left out.
      </PageHead>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        <Reveal>
          <Panel title="Question types">
            <ul className="list-disc space-y-1.5 pl-5 text-[14px]">
              {GRADED_TYPES.map((type) => (
                <li key={type}>{type}</li>
              ))}
            </ul>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">
              Any question can be marked ungraded, which records the answer as a survey
              response without scoring it. Each question carries its own points value and
              an optional explanation.
            </p>
          </Panel>
        </Reveal>

        <Reveal delay={70}>
          <Panel title="Access">
            <ul className="list-disc space-y-1.5 pl-5 text-[14px]">
              <li>Open to anyone with the link, or locked with a passcode</li>
              <li>Ask for a name, an id, both, or neither</li>
              <li>Limit how many attempts each person gets</li>
              <li>Schedule when the test opens and closes</li>
              <li>Close it by hand at any time</li>
            </ul>
            <p className="mt-4 text-[13px] leading-relaxed text-muted">
              Candidates never need an account. They open the link and begin.
            </p>
          </Panel>
        </Reveal>

        <Reveal delay={140}>
          <Panel title="Delivery">
            <ul className="list-disc space-y-1.5 pl-5 text-[14px]">
              <li>All questions on one page, or one question per page</li>
              <li>Shuffle the question order per candidate</li>
              <li>Shuffle the answer choices</li>
              <li>A time limit, enforced on the server</li>
              <li>Answers autosave — a closed browser does not lose the attempt</li>
            </ul>
          </Panel>
        </Reveal>

        <Reveal delay={210}>
          <Panel title="Grading">
            <ul className="list-disc space-y-1.5 pl-5 text-[14px]">
              <li>Automatic grading the moment a test is submitted</li>
              <li>Partial credit on choose-many questions, if you want it</li>
              <li>Override any score by hand</li>
              <li>Leave a comment on an individual answer</li>
              <li>A pass mark, with your own pass and fail messages</li>
            </ul>
          </Panel>
        </Reveal>

        <Reveal delay={280}>
          <Panel title="Results">
            <ul className="list-disc space-y-1.5 pl-5 text-[14px]">
              <li>Average, highest and lowest score, and time taken</li>
              <li>A distribution of the scores</li>
              <li>Percentage correct for every question</li>
              <li>A grid showing every answer by every candidate</li>
              <li>Search by name, with wildcards, or partition by tag</li>
              <li>Archive, trash and restore</li>
              <li>CSV export: a point grid or a response grid</li>
            </ul>
          </Panel>
        </Reveal>

        <Reveal delay={350}>
          <Panel title="What candidates see">
            <p className="text-[14px] leading-relaxed">
              You decide, per test: their score, their own answers, whether each was right
              or wrong, the correct answer, and your explanation. Reveal all of it, none
              of it, or anything in between.
            </p>
          </Panel>
        </Reveal>
      </div>

      <div className="mt-10 text-center">
        <Link to="/build" className="ex-btn-primary ex-btn-lg">
          Build an exam
        </Link>
      </div>
    </Layout>
  );
}

export function Pricing() {
  return (
    <Layout>
      <PageHead eyebrow="Pricing" title="Free until it is not enough">
        Set and mark an exam for nothing. Pay only when the limits get in your way.
      </PageHead>

      <div className="mt-8 grid items-start gap-5 md:grid-cols-2">
        <div className="ex-panel p-6">
          <h2>Free</h2>
          <p className="mt-4 text-[34px] font-bold leading-none tracking-[-0.03em]">$0</p>
          <p className="mt-3 text-[14px] leading-relaxed text-muted">
            Set, distribute and mark a basic exam. One free account, no card.
          </p>
          <ul className="mt-5 space-y-2 text-[14px]">
            {[
              'Up to 50 questions per test',
              'Up to 100 responses per test',
              'Every question type',
              'The full results page and CSV export',
            ].map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden="true" className="text-green">
                  ✓
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <Link to="/build" className="ex-btn-default mt-6 w-full">
            Build an exam
          </Link>
        </div>

        {/* The paid tier carries the brand ring: on a two-card page the eye
            needs telling which one is the recommendation. */}
        <div className="ex-panel border-t-2 border-t-accent p-6 shadow-lift">
          <div className="flex items-center justify-between gap-3">
            <h2>Member</h2>
            <span className="ex-badge-brand">Most useful</span>
          </div>
          <p className="mt-4 text-[34px] font-bold leading-none tracking-[-0.03em]">
            $50
            <span className="text-[15px] font-normal tracking-normal text-muted">
              /year
            </span>
          </p>
          <p className="mt-3 text-[14px] leading-relaxed text-muted">
            Unlimited tests, questions and responses, and a dashboard of everything you
            have built.
          </p>
          <ul className="mt-5 space-y-2 text-[14px]">
            {[
              'No question limit',
              'No response limit',
              'All your tests in one place',
              'Get back into a test without its password',
            ].map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden="true" className="text-brand">
                  ✓
                </span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <Link to="/register" className="ex-btn-primary mt-6 w-full">
            Sign up
          </Link>
        </div>
      </div>

      <Panel title="Notes" className="mt-5">
        <ul className="list-disc space-y-1.5 pl-5 text-[14px]">
          <li>
            Archiving results frees room under the free response cap — archived results do
            not count toward it.
          </li>
          <li>
            An exam&apos;s own password cannot be recovered, as it is stored hashed. You
            do not need it while you are signed in: open the exam from your dashboard.
          </li>
          <li>Trashed results are recoverable for 30 days.</li>
        </ul>
      </Panel>
    </Layout>
  );
}

const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: 'Do I need an account to set an exam?',
    a: (
      <>
        Yes — an exam has to belong to someone, so{' '}
        <Link to="/register">opening an account</Link> is the first step. After that,{' '}
        <Link to="/build">New exam</Link> opens a fresh paper straight away: add questions
        yourself or from your <Link to="/bank">question bank</Link>, then set the exam
        password and attender list when you publish.
      </>
    ),
  },
  {
    q: 'Do my candidates need an account?',
    a: 'Never. They open the link, type their name and the exam password you set at publish, and begin.',
  },
  {
    q: 'I lost the address of my exam. Can you find it?',
    a: 'Yes. Every exam you set belongs to your account, so all of them are listed on your dashboard with their addresses.',
  },
  {
    q: 'I forgot the password for one of my exams.',
    a: 'It cannot be read back — exam passwords are stored hashed — but you do not need it. Sign in and open the exam from your dashboard; the password is only there for reaching an exam without signing in, or for handing one to a colleague.',
  },
  {
    q: 'How does grading work?',
    a: 'Everything except essays is graded the instant a test is submitted. Essays are held as pending until you score them on the Reports tab. You can override any score by hand, including automatically graded ones.',
  },
  {
    q: 'What happens if a test taker closes their browser?',
    a: 'Nothing is lost. Answers save as they are given, and reopening the test link resumes the attempt where they left off. A time limit keeps running, since it is anchored to when they started.',
  },
  {
    q: 'Can two people take the test at the same time?',
    a: 'Yes. Attempts are independent, and each gets its own shuffle if you turned shuffling on.',
  },
  {
    q: 'Can I stop someone taking a test twice?',
    a: 'Set an attempts limit in Settings. It is matched on the id if your test asks for one, otherwise on the name — so asking for an id makes it much harder to work around.',
  },
  {
    q: 'What is the difference between archiving and deleting a result?',
    a: 'Archiving hides a result and stops it counting toward the free response limit, but keeps it. Deleting moves it to the trash, where it is recoverable for 30 days before it goes for good.',
  },
];

export function Faqs() {
  return (
    <Layout>
      <PageHead eyebrow="Help" title="Questions, answered">
        The things people ask before they build their first test.
      </PageHead>

      {/* Native <details>: the list is long, it collapses without JavaScript,
          and the browser's own find-in-page can still open a closed answer. */}
      <div className="mx-auto mt-8 max-w-prose space-y-2.5">
        {FAQS.map((entry, index) => (
          <details
            key={entry.q}
            className="group border-t border-line py-4"
            open={index === 0}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-semibold">
              {entry.q}
              <span
                aria-hidden="true"
                className="shrink-0 text-muted transition-transform group-open:rotate-45"
              >
                +
              </span>
            </summary>
            <p className="mt-3 text-[14px] leading-relaxed text-muted">{entry.a}</p>
          </details>
        ))}
      </div>
    </Layout>
  );
}

export function NotFound() {
  return (
    <Layout width="narrow">
      <div className="animate-rise py-10 text-center">
        <p className="ex-display text-[80px] text-accent">404</p>
        <h1 className="mt-4">Page not found</h1>
        <p className="mx-auto mt-3 max-w-prose text-[14px] leading-relaxed text-muted">
          There is nothing here. If you were given a test link, check it for typos — a
          test URL looks like <span className="ex-code">/python-quiz-k7m2</span>.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/" className="ex-btn-primary">
            Go home
          </Link>
          <Link to="/build" className="ex-btn-default">
            Build an exam
          </Link>
        </div>
      </div>
    </Layout>
  );
}
