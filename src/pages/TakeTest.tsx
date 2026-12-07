import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage, fieldErrors } from '../api/client';
import { getAttemptState, getPublicTest, startAttempt } from '../api/tests';
import { Logo } from '../components/Layout';
import { Alert, Field, Panel, Spinner } from '../components/ui';
import { clearAttemptToken, getAttemptToken, setAttemptToken } from '../lib/adminTokens';
import type { AttemptState, PublicTest } from '../types';
import TakeExam from './TakeExam';

/**
 * The test's own URL — what a taker opens.
 *
 * Deliberately not wrapped in the site Layout: a candidate should see the exam
 * and an Admin link, not a marketing nav that invites them to go and build one.
 * This matches Examine, where the test URL carries only a Test and an Admin tab.
 *
 * On mount it looks for an unfinished attempt for this test and resumes it, so
 * a reload or a crashed browser does not cost somebody their work.
 */
export default function TakeTest() {
  const { publicId = '' } = useParams();

  const [test, setTest] = useState<PublicTest | null>(null);
  const [attempt, setAttempt] = useState<AttemptState | null>(null);
  const [attemptToken, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const boot = useCallback(async () => {
    setLoading(true);
    try {
      const info = await getPublicTest(publicId);
      setTest(info);

      const stored = getAttemptToken(publicId);
      if (stored) {
        try {
          const resumed = await getAttemptState(stored);
          setAttempt(resumed);
          setToken(stored);
        } catch {
          // Already submitted, or the token is stale. Start fresh.
          clearAttemptToken(publicId);
        }
      }
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [publicId]);

  useEffect(() => {
    void boot();
  }, [boot]);

  function onStarted(state: AttemptState & { attempt_token: string }) {
    setAttemptToken(publicId, state.attempt_token);
    setToken(state.attempt_token);
    setAttempt(state);
  }

  if (loading) {
    return (
      <TakerFrame publicId={publicId}>
        <Spinner label="Loading test…" />
      </TakerFrame>
    );
  }

  if (notFound || !test) {
    return (
      <TakerFrame publicId={publicId}>
        <Panel>
          <h1>Nothing here</h1>
          <p className="mt-2 text-sm text-muted">
            There is no exam at <span className="ex-code">/{publicId}</span>. Check the
            link you were given — the id is case-sensitive and has no spaces.
          </p>
        </Panel>
      </TakerFrame>
    );
  }

  if (attempt && attemptToken) {
    return (
      <TakeExam
        publicId={publicId}
        test={test}
        initialState={attempt}
        attemptToken={attemptToken}
      />
    );
  }

  if (test.is_admin) {
    return (
      <TakerFrame publicId={publicId}>
        <Panel>
          <h1>{test.name}</h1>
          <Alert kind="warn" className="mt-4">
            You manage this exam, so you can’t take it. Candidates open this link to sit it;
            to see what they will see, use Preview.
          </Alert>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link to={`/${publicId}/preview`} className="ex-btn-primary">
              Preview exam
            </Link>
            <Link to={`/${publicId}/admin`} className="ex-btn-default">
              Manage exam
            </Link>
          </div>
        </Panel>
      </TakerFrame>
    );
  }

  return (
    <TakerFrame publicId={publicId}>
      <StartForm test={test} onStarted={onStarted} />
    </TakerFrame>
  );
}

/** Minimal chrome for candidates: the wordmark and an Admin link. */
export function TakerFrame({
  publicId,
  children,
}: {
  publicId: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-page">
      <header className="sticky top-0 z-30 border-b border-line bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-content items-center gap-3 px-4 py-2.5">
          <Link to="/" className="no-underline hover:no-underline">
            <Logo className="text-[16px]" />
          </Link>
          <span className="ex-code text-[12px]">/{publicId}</span>
          <Link to={`/${publicId}/admin`} className="ex-btn-ghost ex-btn-sm ml-auto">
            Admin
          </Link>
        </div>
      </header>

      <main className="mx-auto w-full max-w-prose flex-1 px-4 py-8 sm:py-10">
        {children}
      </main>

      {/* A taker gets a one-line footer, not the marketing one: nothing here
          should invite them away from the test they were sent to sit. */}
      <footer className="border-t border-line bg-white py-5">
        <p className="mx-auto max-w-content px-4 text-[12px] text-muted">
          Set with <Link to="/">Examine</Link>
        </p>
      </footer>
    </div>
  );
}

function StartForm({
  test,
  onStarted,
}: {
  test: PublicTest;
  onStarted: (state: AttemptState & { attempt_token: string }) => void;
}) {
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [passcode, setPasscode] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    setErrors({});
    try {
      onStarted(
        await startAttempt(test.public_id, {
          name: name.trim(),
          identifier: identifier.trim(),
          passcode,
        }),
      );
    } catch (error) {
      setErrors(fieldErrors(error));
      setFailure(errorMessage(error, 'Could not start the test.'));
    } finally {
      setBusy(false);
    }
  }

  if (!test.is_open) {
    return (
      <Panel bodyClassName="p-5 sm:p-6">
        <h1>{test.name}</h1>
        <Alert kind="warn" className="mt-3">
          {test.closed_reason ?? 'This test is not available.'}
        </Alert>
      </Panel>
    );
  }

  return (
    <>
      <Panel className="animate-rise" bodyClassName="p-5 sm:p-7">
        <h1 className="text-[28px]">{test.name}</h1>

        {/* The three facts a taker wants before committing: how long it is,
            how much it is worth, and whether a clock is running. */}
        <div className="mt-4 flex flex-wrap gap-2">
          <span className="ex-chip">
            {test.question_count} question{test.question_count === 1 ? '' : 's'}
          </span>
          {Number(test.total_points) > 0 && (
            <span className="ex-chip">{test.total_points} points</span>
          )}
          {test.candidate_limit !== null && test.places_left !== null && (
            <span className={test.places_left === 0 ? 'ex-badge-danger' : 'ex-chip'}>
              {test.places_left === 0
                ? 'Full'
                : `${test.places_left} of ${test.candidate_limit} place${
                    test.candidate_limit === 1 ? '' : 's'
                  } left`}
            </span>
          )}
          {test.time_limit_minutes ? (
            <span className="ex-badge-warn">{test.time_limit_minutes} min limit</span>
          ) : (
            <span className="ex-chip">No time limit</span>
          )}
        </div>

        {test.intro_text && (
          <p className="mt-5 whitespace-pre-wrap border-l-2 border-line pl-4 text-[14px] leading-relaxed">
            {test.intro_text}
          </p>
        )}

        {test.time_limit_minutes && (
          <p className="ex-hint mt-4">The clock starts the moment you begin.</p>
        )}

        {/* Full is not closed: this page cannot tell who is looking, and
            someone who already has a place may still come back. The server
            decides when they press start; this only warns newcomers first. */}
        {test.places_left === 0 && (
          <Alert kind="warn" className="mt-5">
            Every place on this exam has been taken. If you have sat it before, you can
            still continue; anyone new will be turned away.
          </Alert>
        )}

        <form onSubmit={onSubmit} className="mt-6 border-t border-line pt-6" noValidate>
          {failure && !Object.keys(errors).length && (
            <Alert kind="error" className="mb-4">
              {failure}
            </Alert>
          )}

          {test.require_name && (
            <Field label="Your name" htmlFor="taker-name" error={errors.name}>
              <input
                id="taker-name"
                className="ex-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoFocus
                autoComplete="name"
              />
            </Field>
          )}

          {test.require_identifier && (
            <Field
              label="Your id"
              htmlFor="taker-id"
              hint="Your student or employee number."
              error={errors.identifier}
              className="mt-4"
            >
              <input
                id="taker-id"
                className="ex-input"
                value={identifier}
                onChange={(event) => setIdentifier(event.target.value)}
              />
            </Field>
          )}

          {test.requires_passcode && (
            <Field
              label="Exam password"
              htmlFor="taker-passcode"
              hint="Given to you by whoever set the test."
              error={errors.passcode}
              className="mt-4"
            >
              <input
                id="taker-passcode"
                className="ex-input"
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                autoComplete="off"
              />
            </Field>
          )}

          <button
            type="submit"
            className="ex-btn-primary ex-btn-lg mt-5 w-full"
            disabled={busy}
          >
            {busy ? 'Starting…' : 'Begin the exam'}
          </button>
        </form>
      </Panel>

      <p className="mt-4 text-center text-xs text-muted">
        Your answers save as you go. If your browser closes, reopen this link to carry on.
      </p>
    </>
  );
}
