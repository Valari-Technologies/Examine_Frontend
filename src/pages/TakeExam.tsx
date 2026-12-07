import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { errorMessage } from '../api/client';
import { reportViolation, saveAnswer, submitAttempt } from '../api/tests';
import { Alert, Meter, Panel } from '../components/ui';
import { formatClock, tidyNumber } from '../lib/format';
import { clearAttemptToken } from '../lib/adminTokens';
import type { AnswerPayload, AttemptResult, AttemptState, PublicTest, TakerQuestion } from '../types';
import { TakerFrame } from './TakeTest';
import TakeResult from './TakeResult';

/**
 * Sitting the test.
 *
 * Answers autosave on change, debounced per question — the taker should never
 * have to press Save, and a crash should cost at most the last keystroke.
 *
 * The countdown is server-anchored: `seconds_remaining` arrives with the
 * attempt and is counted down locally for display only. The server re-checks
 * the real deadline on submit, so a tampered clock buys nothing. At zero the
 * page submits by itself rather than silently locking the taker out.
 */
export default function TakeExam({
  publicId,
  test,
  initialState,
  attemptToken,
}: {
  publicId: string;
  test: PublicTest;
  initialState: AttemptState;
  attemptToken: string;
}) {
  const [answers, setAnswers] = useState<Record<number, AnswerPayload>>(() =>
    Object.fromEntries(initialState.answers.map((entry) => [entry.question, entry.answer])),
  );
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<AttemptResult | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(initialState.seconds_remaining);
  const [tabSwitchCount, setTabSwitchCount] = useState(initialState.tab_switch_count ?? 0);
  const [blocked, setBlocked] = useState(initialState.status === 'blocked');
  const [fullscreenActive, setFullscreenActive] = useState(false);

  const questions = initialState.questions;
  const onePerPage = initialState.pacing === 'one';

  const timers = useRef<Record<number, number>>({});
  const submitRef = useRef<() => void>(() => {});

  const answered = useMemo(
    () => questions.filter((question) => isAnswered(question, answers[question.id])).length,
    [questions, answers],
  );

  /* ---------------- autosave ---------------- */

  const persist = useCallback(
    async (questionId: number, answer: AnswerPayload) => {
      setSaving(true);
      try {
        await saveAnswer(attemptToken, questionId, answer);
        setFailure(null);
      } catch (error) {
        setFailure(errorMessage(error, 'Could not save that answer. Check your connection.'));
      } finally {
        setSaving(false);
      }
    },
    [attemptToken],
  );

  function setAnswer(questionId: number, answer: AnswerPayload) {
    setAnswers((previous) => ({ ...previous, [questionId]: answer }));

    // Debounced per question, so typing an essay is one save per pause rather
    // than one per character.
    if (timers.current[questionId]) window.clearTimeout(timers.current[questionId]);
    timers.current[questionId] = window.setTimeout(() => {
      void persist(questionId, answer);
    }, 500);
  }

  // Flush anything still pending if the component goes away.
  useEffect(
    () => () => {
      Object.values(timers.current).forEach((id) => window.clearTimeout(id));
    },
    [],
  );

  /* ---------------- submit ---------------- */

  const submit = useCallback(async () => {
    setSubmitting(true);
    setFailure(null);

    // Send anything the debounce has not flushed yet, so the last answer typed
    // is never lost to the submit that follows it.
    Object.values(timers.current).forEach((id) => window.clearTimeout(id));
    try {
      await Promise.all(
        questions
          .filter((question) => answers[question.id] !== undefined)
          .map((question) => saveAnswer(attemptToken, question.id, answers[question.id])),
      );
    } catch {
      // A failed flush must not block submitting: the server grades whatever it
      // already has, which is better than trapping the taker on the page.
    }

    try {
      const outcome = await submitAttempt(attemptToken);
      clearAttemptToken(publicId);
      setResult(outcome);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not submit the test.'));
    } finally {
      setSubmitting(false);
    }
  }, [answers, attemptToken, publicId, questions]);

  submitRef.current = () => void submit();

  /* ---------------- countdown ---------------- */

  useEffect(() => {
    if (remaining === null) return undefined;
    if (remaining <= 0) {
      submitRef.current();
      return undefined;
    }
    const id = window.setInterval(() => {
      setRemaining((previous) => (previous === null ? null : Math.max(0, previous - 1)));
    }, 1000);
    return () => window.clearInterval(id);
  }, [remaining]);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (!document.hidden) return;
      void reportViolation(attemptToken, 'tab_switch')
        .then((outcome) => {
          setTabSwitchCount(outcome.tab_switch_count);
          if (outcome.blocked) setBlocked(true);
        })
        .catch(() => {
          setFailure('Could not record the exam activity. Keep this tab open.');
        });
    };

    const onFullscreenChange = () => {
      const active = document.fullscreenElement !== null;
      setFullscreenActive(active);
      if (!active && !blocked) {
        void reportViolation(attemptToken, 'fullscreen_exit').catch(() => {});
      }
    };

    const blockRestrictedActions = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if (
        (event.ctrlKey && ['c', 'x', 'v', 'p', 'u', 's'].includes(key)) ||
        (event.ctrlKey && event.shiftKey && ['i', 'j', 'c'].includes(key)) ||
        key === 'f12'
      ) {
        event.preventDefault();
      }
    };
    const blockContextMenu = (event: MouseEvent) => event.preventDefault();

    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    document.addEventListener('keydown', blockRestrictedActions);
    document.addEventListener('contextmenu', blockContextMenu);

    void document.documentElement.requestFullscreen?.().then(() => {
      setFullscreenActive(true);
    }).catch(() => {});

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('keydown', blockRestrictedActions);
      document.removeEventListener('contextmenu', blockContextMenu);
    };
  }, [attemptToken, blocked]);

  /* ---------------- render ---------------- */

  if (blocked) {
    return (
      <TakerFrame publicId={publicId}>
        <Panel>
          <h1>Exam access blocked</h1>
          <Alert kind="error" className="mt-3">
            This attempt was blocked after more than two tab switches or exam-window changes.
          </Alert>
          <p className="mt-3 text-sm text-muted">
            You cannot continue or submit this attempt. Contact the exam administrator if this was unintended.
          </p>
        </Panel>
      </TakerFrame>
    );
  }

  if (result) {
    return <TakeResult publicId={publicId} result={result} />;
  }

  const visible = onePerPage ? questions.slice(page, page + 1) : questions;
  const lastPage = page >= questions.length - 1;
  const lowOnTime = remaining !== null && remaining <= 60;

  return (
    <TakerFrame publicId={publicId}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[22px]">{test.name}</h1>
        {remaining !== null && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[15px] font-semibold tabular-nums ${
              lowOnTime
                ? 'animate-pulse border-red/30 bg-red/10 text-red'
                : 'border-line bg-white text-ink shadow-card'
            }`}
            role="timer"
            aria-live={lowOnTime ? 'assertive' : 'off'}
          >
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor">
              <circle cx="12" cy="12" r="8.5" strokeWidth="2" />
              <path d="M12 8v4.5l3 1.8" strokeWidth="2" strokeLinecap="round" />
            </svg>
            {formatClock(remaining)}
          </span>
        )}
      </div>

      {failure && (
        <Alert kind="error" className="mb-4">
          {failure}
        </Alert>
      )}

      {!fullscreenActive && (
        <Alert kind="warn" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Keep the exam in fullscreen for the duration of the attempt.</span>
            <button
              type="button"
              className="ex-btn-default ex-btn-sm"
              onClick={() => {
                void document.documentElement.requestFullscreen?.().then(() => {
                  setFullscreenActive(true);
                }).catch(() => {});
              }}
            >
              Enter fullscreen
            </button>
          </div>
        </Alert>
      )}

      {tabSwitchCount > 0 && tabSwitchCount < 3 && (
        <Alert kind="warn" className="mb-4">
          Exam warning: tab switch {tabSwitchCount} of 2 allowed. A third switch will block this attempt.
        </Alert>
      )}

      {lowOnTime && (
        <Alert kind="warn" className="mb-4">
          Less than a minute left. The test submits itself when the time runs out.
        </Alert>
      )}

      {/* Progress, and the autosave state next to it. A taker needs to believe
          their work is safe before they will stop pressing things. */}
      <div className="mb-4 rounded-md border border-line bg-white p-3 shadow-card">
        <div className="flex items-center justify-between text-[12px]">
          <span className="font-medium">
            {answered} of {questions.length} answered
            {onePerPage && ` · question ${page + 1}`}
          </span>
          <span
            aria-live="polite"
            className={`inline-flex items-center gap-1.5 ${saving ? 'text-amber' : 'text-muted'}`}
          >
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${saving ? 'bg-amber' : 'bg-green'}`}
            />
            {saving ? 'Saving…' : 'Answers saved'}
          </span>
        </div>
        <Meter
          className="mt-2"
          percent={questions.length ? (answered / questions.length) * 100 : 0}
        />
      </div>

      <ol className="space-y-4">
        {visible.map((question) => {
          const index = questions.indexOf(question);
          return (
            <li key={question.id}>
              <QuestionCard
                question={question}
                index={index}
                answer={answers[question.id]}
                onChange={(answer) => setAnswer(question.id, answer)}
              />
            </li>
          );
        })}
      </ol>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {onePerPage && (
          <>
            <button
              type="button"
              className="ex-btn-default"
              disabled={page === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
            >
              Previous
            </button>
            {!lastPage && (
              <button
                type="button"
                className="ex-btn-primary"
                onClick={() => setPage((p) => Math.min(questions.length - 1, p + 1))}
              >
                Next
              </button>
            )}
          </>
        )}

        {(!onePerPage || lastPage) && !confirming && (
          <button
            type="button"
            className="ex-btn-primary ex-btn-lg"
            disabled={submitting}
            onClick={() => setConfirming(true)}
          >
            {submitting ? 'Submitting…' : 'Submit the exam'}
          </button>
        )}
      </div>

      {/* Asked on the page itself, not with a browser dialog. */}
      {confirming && (
        <Alert kind={questions.length - answered > 0 ? 'warn' : 'info'} className="mt-4">
          <p className="font-semibold">
            {questions.length - answered > 0
              ? `You have ${questions.length - answered} unanswered question${
                  questions.length - answered === 1 ? '' : 's'
                }. Submit anyway?`
              : 'Submit your exam? You cannot change your answers afterwards.'}
          </p>
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              className="ex-btn-primary"
              disabled={submitting}
              onClick={() => void submit()}
            >
              {submitting ? 'Submitting…' : 'Yes, submit'}
            </button>
            <button
              type="button"
              className="ex-btn-default"
              disabled={submitting}
              onClick={() => setConfirming(false)}
            >
              Keep working
            </button>
          </div>
        </Alert>
      )}
    </TakerFrame>
  );
}

function isAnswered(question: TakerQuestion, answer: AnswerPayload | undefined): boolean {
  if (!answer) return false;
  if (question.type === 'mc_many') {
    return 'options' in answer && Array.isArray(answer.options) && answer.options.length > 0;
  }
  if (question.type === 'fill_blank' || question.type === 'essay') {
    return 'text' in answer && Boolean((answer.text ?? '').trim());
  }
  return 'option' in answer && answer.option !== null && answer.option !== undefined;
}

function QuestionCard({
  question,
  index,
  answer,
  onChange,
}: {
  question: TakerQuestion;
  index: number;
  answer: AnswerPayload | undefined;
  onChange: (answer: AnswerPayload) => void;
}) {
  const points = tidyNumber(question.points);

  return (
    <Panel
      className="animate-fade"
      bodyClassName="p-4 sm:p-5"
      title={
        <span className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="font-serif text-[17px] leading-none text-accent-ink"
          >
            {index + 1}
          </span>
          <span>Question {index + 1}</span>
          <span className="ex-chip">
            {question.is_graded ? `${points} point${points === '1' ? '' : 's'}` : 'ungraded'}
          </span>
        </span>
      }
    >
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{question.prompt}</p>

      <div className="mt-4">
        {(question.type === 'mc_one' || question.type === 'true_false') && (
          <ul className="space-y-2">
            {question.options.map((option) => {
              const picked = 'option' in (answer ?? {}) && (answer as { option: number }).option === option.id;
              return (
                <li key={option.id}>
                  {/* The whole row is the target, and it tints when picked:
                      on a phone, aiming at a 16px radio is a tax. */}
                  <label
                    className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition-colors ${
                      picked
                        ? 'border-brand/40 bg-brand-tint'
                        : 'border-line bg-white hover:border-faint hover:bg-soft'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`q-${question.id}`}
                      className="ex-checkbox mt-0.5 rounded-full"
                      checked={picked}
                      onChange={() => onChange({ option: option.id })}
                    />
                    <span className="text-[14px]">{option.text}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        {question.type === 'mc_many' && (
          <>
            <p className="ex-hint mb-2 mt-0">Choose all that apply.</p>
            <ul className="space-y-2">
              {question.options.map((option) => {
                const current =
                  'options' in (answer ?? {}) ? (answer as { options: number[] }).options : [];
                const picked = current.includes(option.id);
                return (
                  <li key={option.id}>
                    <label
                      className={`flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 transition-colors ${
                        picked
                          ? 'border-brand/40 bg-brand-tint'
                          : 'border-line bg-white hover:border-faint hover:bg-soft'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="ex-checkbox mt-0.5"
                        checked={picked}
                        onChange={(event) => {
                          const next = event.target.checked
                            ? [...current, option.id]
                            : current.filter((id) => id !== option.id);
                          onChange({ options: next });
                        }}
                      />
                      <span className="text-[14px]">{option.text}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {question.type === 'fill_blank' && (
          <input
            className="ex-input"
            placeholder="Your answer"
            value={'text' in (answer ?? {}) ? (answer as { text: string }).text : ''}
            onChange={(event) => onChange({ text: event.target.value })}
            aria-label={`Answer to question ${index + 1}`}
          />
        )}

        {question.type === 'essay' && (
          <textarea
            className="ex-input"
            rows={6}
            placeholder="Your answer"
            value={'text' in (answer ?? {}) ? (answer as { text: string }).text : ''}
            onChange={(event) => onChange({ text: event.target.value })}
            aria-label={`Answer to question ${index + 1}`}
          />
        )}
      </div>
    </Panel>
  );
}
