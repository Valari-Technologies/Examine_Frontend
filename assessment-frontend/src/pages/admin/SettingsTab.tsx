import { useEffect, useRef, useState } from 'react';
import { errorMessage } from '../../api/client';
import { updateTest } from '../../api/tests';
import { Alert, Check, Field, Panel } from '../../components/ui';
import type { Pacing, TestSettings } from '../../types';
import AdministratorsPanel from './AdministratorsPanel';

/**
 * The Settings tab.
 *
 * Saves are debounced and automatic — Examine autosaves while you edit, and a
 * Save button on a form this long is a trap, because nothing tells you which of
 * thirty controls you forgot to commit. The trade-off is that a failed save has
 * to be surfaced loudly, which is what the status line under the heading does.
 */
export default function SettingsTab({
  test,
  token,
  onChange,
}: {
  test: TestSettings;
  token: string;
  onChange: (next: TestSettings) => void;
}) {
  const [draft, setDraft] = useState<TestSettings>(test);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [failure, setFailure] = useState<string | null>(null);

  const pending = useRef<Partial<TestSettings>>({});
  const timer = useRef<number | null>(null);

  // Any queued edit must still reach the server if the tab unmounts first.
  const flush = useRef<() => void>(() => {});

  useEffect(() => setDraft(test), [test.public_id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send() {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length) return;

    setState('saving');
    setFailure(null);
    try {
      const saved = await updateTest(test.public_id, token, patch);
      onChange(saved);
      setDraft(saved);
      setState('saved');
    } catch (error) {
      setState('error');
      setFailure(errorMessage(error, 'Could not save that change.'));
    }
  }

  flush.current = send;

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
      flush.current();
    },
    [],
  );

  function set<K extends keyof TestSettings>(key: K, value: TestSettings[K]) {
    setDraft((previous) => ({ ...previous, [key]: value }));
    pending.current = { ...pending.current, [key]: value };
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void send(), 600);
  }

  /** Text inputs that hold a number, where "" must mean null, not 0. */
  function setOptionalNumber(
    key: 'time_limit_minutes' | 'max_attempts' | 'max_candidates' | 'passing_percent',
    raw: string,
  ) {
    const trimmed = raw.trim();
    if (trimmed === '') {
      set(key, null);
      return;
    }
    const parsed = Number(trimmed);
    if (Number.isNaN(parsed) || parsed < 0) return;
    set(key, parsed);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h2>Settings</h2>
        {/* Settings autosave, so this indicator is the only signal that the
            change took. It earns a dot. */}
        <span
          className={`inline-flex items-center gap-1.5 text-[12px] ${
            state === 'error'
              ? 'text-red'
              : state === 'saving'
                ? 'text-amber'
                : 'text-muted'
          }`}
          aria-live="polite"
        >
          <span
            aria-hidden="true"
            className={`h-1.5 w-1.5 rounded-full ${
              state === 'error' ? 'bg-red' : state === 'saving' ? 'bg-amber' : 'bg-green'
            }`}
          />
          {state === 'saving' && 'Saving…'}
          {state === 'saved' && 'All changes saved'}
          {state === 'error' && 'Not saved'}
        </span>
      </div>

      {failure && <Alert kind="error">{failure}</Alert>}

      <Panel title="The basics">
        <Field label="Exam name" htmlFor="s-name">
          <input
            id="s-name"
            className="ex-input"
            value={draft.name}
            maxLength={255}
            onChange={(event) => set('name', event.target.value)}
          />
        </Field>

        <Field
          label="Introduction"
          htmlFor="s-intro"
          hint="Shown on the start page, before anybody begins."
          className="mt-4"
        >
          <textarea
            id="s-intro"
            className="ex-input"
            rows={3}
            value={draft.intro_text}
            onChange={(event) => set('intro_text', event.target.value)}
          />
        </Field>
      </Panel>

      <Panel title="Who can take it">
        <Field
          label="Exam password"
          htmlFor="s-passcode"
          hint="Leave blank to let anyone with the link take the test."
        >
          <input
            id="s-passcode"
            className="ex-input"
            value={draft.passcode}
            maxLength={128}
            onChange={(event) => set('passcode', event.target.value)}
          />
        </Field>

        <div className="mt-3 space-y-1">
          <Check
            checked={draft.require_name}
            onChange={(next) => set('require_name', next)}
            label="Ask for the test taker's name"
            hint="Without this, results come in anonymous."
          />
          <Check
            checked={draft.require_identifier}
            onChange={(next) => set('require_identifier', next)}
            label="Also ask for an id"
            hint="A student number or employee id. Used to match repeat attempts to the same person."
          />
        </div>

        <Field
          label="Maximum candidates"
          htmlFor="s-candidates"
          className="mt-4 max-w-xs"
          hint={
            <>
              How many different people may sit it. Blank for no limit.{' '}
              {draft.candidate_count > 0 && (
                <>
                  {draft.candidate_count} {draft.candidate_count === 1 ? 'has' : 'have'} a
                  place so far.
                </>
              )}
            </>
          }
        >
          <input
            id="s-candidates"
            className="ex-input"
            inputMode="numeric"
            placeholder="No limit"
            value={draft.max_candidates ?? ''}
            onChange={(event) => setOptionalNumber('max_candidates', event.target.value)}
          />
        </Field>

        {draft.max_candidates !== null &&
          draft.max_candidates > 0 &&
          draft.candidate_count >= draft.max_candidates && (
            <Alert kind="warn" className="mt-3">
              {draft.candidate_count > draft.max_candidates
                ? `${draft.candidate_count} people already have a place, more than the new limit of ${draft.max_candidates}. Nobody loses their place, but no one new can start.`
                : 'Every place is taken. Candidates who already have a place can still come back; no one new can start.'}
            </Alert>
          )}

        <p className="ex-hint">
          The limit counts people, not attempts: someone who has sat it can come back for
          another try (up to &ldquo;Attempts allowed&rdquo;) even when every place is
          taken. People are matched by their id if you ask for one, otherwise by name.
        </p>
      </Panel>

      <Panel title="How it runs">
        <div className="grid gap-4 md:grid-cols-2">
          <Field label="Time limit (minutes)" htmlFor="s-time" hint="Blank for no limit.">
            <input
              id="s-time"
              className="ex-input"
              inputMode="numeric"
              value={draft.time_limit_minutes ?? ''}
              onChange={(event) =>
                setOptionalNumber('time_limit_minutes', event.target.value)
              }
            />
          </Field>

          <Field
            label="Attempts allowed"
            htmlFor="s-attempts"
            hint="Blank for unlimited."
          >
            <input
              id="s-attempts"
              className="ex-input"
              inputMode="numeric"
              value={draft.max_attempts ?? ''}
              onChange={(event) => setOptionalNumber('max_attempts', event.target.value)}
            />
          </Field>
        </div>

        <Field label="Question pacing" htmlFor="s-pacing" className="mt-4">
          <select
            id="s-pacing"
            className="ex-select"
            value={draft.pacing}
            onChange={(event) => set('pacing', event.target.value as Pacing)}
          >
            <option value="all">All questions on one page</option>
            <option value="one">One question per page</option>
          </select>
        </Field>

        <div className="mt-3 space-y-1">
          <Check
            checked={draft.shuffle_questions}
            onChange={(next) => set('shuffle_questions', next)}
            label="Shuffle the question order"
          />
          <Check
            checked={draft.shuffle_options}
            onChange={(next) => set('shuffle_options', next)}
            label="Shuffle the answer choices"
          />
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <Field
            label="Pass mark (%)"
            htmlFor="s-pass"
            hint="Blank to not mark results pass or fail."
          >
            <input
              id="s-pass"
              className="ex-input"
              inputMode="numeric"
              value={draft.passing_percent ?? ''}
              onChange={(event) =>
                setOptionalNumber('passing_percent', event.target.value)
              }
            />
          </Field>
        </div>

        <div className="mt-3">
          <Check
            checked={draft.partial_credit}
            onChange={(next) => set('partial_credit', next)}
            label="Give partial credit on choose-many questions"
            hint="Credit per correct box ticked, less a penalty per wrong one. Never below zero."
          />
        </div>
      </Panel>

      <Panel title="When it is open">
        <div className="grid gap-4 md:grid-cols-2">
          <Field
            label="Opens at"
            htmlFor="s-opens"
            hint="Blank to open as soon as published."
          >
            <input
              id="s-opens"
              type="datetime-local"
              className="ex-input"
              value={toLocalInput(draft.opens_at)}
              onChange={(event) => set('opens_at', fromLocalInput(event.target.value))}
            />
          </Field>
          <Field
            label="Closes at"
            htmlFor="s-closes"
            hint="Blank to stay open until you close it."
          >
            <input
              id="s-closes"
              type="datetime-local"
              className="ex-input"
              value={toLocalInput(draft.closes_at)}
              onChange={(event) => set('closes_at', fromLocalInput(event.target.value))}
            />
          </Field>
        </div>
      </Panel>

      <Panel title="What the test taker sees afterwards">
        <div className="space-y-1">
          <Check
            checked={draft.show_score}
            onChange={(next) => set('show_score', next)}
            label="Their score"
          />
          <Check
            checked={draft.show_responses}
            onChange={(next) => set('show_responses', next)}
            label="Their own answers"
          />
          <Check
            checked={draft.show_correctness}
            onChange={(next) => set('show_correctness', next)}
            disabled={!draft.show_responses}
            label="Whether each answer was right or wrong"
            hint={!draft.show_responses ? 'Needs "their own answers" above.' : undefined}
          />
          <Check
            checked={draft.show_correct_answer}
            onChange={(next) => set('show_correct_answer', next)}
            disabled={!draft.show_responses}
            label="The correct answer"
            hint={
              draft.show_responses
                ? 'Reveals the answer key to anyone who takes the test.'
                : 'Needs "their own answers" above.'
            }
          />
          <Check
            checked={draft.show_explanation}
            onChange={(next) => set('show_explanation', next)}
            disabled={!draft.show_responses}
            label="Your explanation for each question"
            hint={!draft.show_responses ? 'Needs "their own answers" above.' : undefined}
          />
        </div>

        <Field label="Closing message" htmlFor="s-conclusion" className="mt-4">
          <textarea
            id="s-conclusion"
            className="ex-input"
            rows={2}
            value={draft.conclusion_text}
            onChange={(event) => set('conclusion_text', event.target.value)}
          />
        </Field>

        {draft.passing_percent !== null && (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <Field label="Message when they pass" htmlFor="s-pass-msg">
              <textarea
                id="s-pass-msg"
                className="ex-input"
                rows={2}
                value={draft.pass_message}
                onChange={(event) => set('pass_message', event.target.value)}
              />
            </Field>
            <Field label="Message when they fail" htmlFor="s-fail-msg">
              <textarea
                id="s-fail-msg"
                className="ex-input"
                rows={2}
                value={draft.fail_message}
                onChange={(event) => set('fail_message', event.target.value)}
              />
            </Field>
          </div>
        )}
      </Panel>

      <AdministratorsPanel
        publicId={test.public_id}
        token={token}
        viewerRole={test.viewer_role}
      />
    </div>
  );
}

/** ISO → the value a datetime-local input wants, in the viewer's own zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
