import { useCallback, useEffect, useState } from 'react';
import { errorMessage, fieldErrors } from '../../api/client';
import { getWarnings, setStatus, updateTest } from '../../api/tests';
import { Alert, Field, Panel, Spinner } from '../../components/ui';
import type { TestSettings } from '../../types';

/**
 * The Publish tab: check for problems, publish, then hand over the URL.
 *
 * The warnings list comes from the server rather than being recomputed here,
 * because it has to agree exactly with what the publish endpoint will allow.
 * Two implementations of "is this test ready" would drift.
 */
export default function PublishTab({
  test,
  token,
  onChange,
}: {
  test: TestSettings;
  token: string;
  onChange: (next: TestSettings) => void;
}) {
  const [warnings, setWarnings] = useState<string[]>([]);
  const [canPublish, setCanPublish] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);

  // The access form: everything an attender's entry depends on.
  const [name, setName] = useState(test.name);
  const [passcode, setPasscode] = useState(test.passcode);
  const [roster, setRoster] = useState((test.allowed_candidates ?? []).join('\n'));
  const [cap, setCap] = useState(test.max_candidates ? String(test.max_candidates) : '');

  function accessFields() {
    const names = roster
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    return {
      name: name.trim(),
      passcode: passcode.trim(),
      allowed_candidates: names,
      max_candidates: cap.trim() ? Number(cap) : null,
    };
  }

  function checkAccess() {
    const fields = accessFields();
    const next: Record<string, string> = {};
    if (!fields.name) next.name = 'Give the exam a name.';
    if (!fields.passcode) next.passcode = 'Set the password attenders will type.';
    if (cap.trim() && (!Number.isInteger(fields.max_candidates) || (fields.max_candidates ?? 0) < 1)) {
      next.max_candidates = 'A whole number, 1 or more — or leave it blank.';
    }
    setErrors(next);
    return Object.keys(next).length === 0 ? fields : null;
  }

  async function saveAccess() {
    const fields = checkAccess();
    if (!fields) return;
    setBusy(true);
    setFailure(null);
    setSaved(false);
    try {
      onChange(await updateTest(test.public_id, token, fields));
      setSaved(true);
    } catch (error) {
      setErrors(fieldErrors(error));
      setFailure(errorMessage(error, 'Could not save the access settings.'));
    } finally {
      setBusy(false);
    }
  }

  const testUrl = `${window.location.origin}/${test.public_id}`;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getWarnings(test.public_id, token);
      setWarnings(data.warnings);
      setCanPublish(data.can_publish);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not check the test.'));
    } finally {
      setLoading(false);
    }
  }, [test.public_id, token]);

  useEffect(() => {
    void load();
  }, [load, test.question_count, test.updated_at]);

  async function act(action: 'publish' | 'close' | 'reopen' | 'unpublish') {
    let fields = {};
    if (action === 'publish') {
      const checked = checkAccess();
      if (!checked) return;
      fields = checked;
    }
    setBusy(true);
    setFailure(null);
    try {
      onChange(await setStatus(test.public_id, token, action, fields));
    } catch (error) {
      setErrors(fieldErrors(error));
      setFailure(errorMessage(error, 'Could not change the test status.'));
    } finally {
      setBusy(false);
    }
  }

  async function copyUrl() {
    try {
      await navigator.clipboard.writeText(testUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access can be refused; the URL is selectable on screen anyway.
      setFailure('Could not copy automatically — select the URL and copy it.');
    }
  }

  return (
    <div className="space-y-4">
      <h2>Publish</h2>

      {failure && <Alert kind="error">{failure}</Alert>}

      <Panel title="Before you publish">
        {loading ? (
          <Spinner label="Checking…" />
        ) : warnings.length === 0 ? (
          <Alert kind="ok">No problems found. This test is ready to go.</Alert>
        ) : (
          <>
            <p className="mb-3 text-[13px] text-muted">
              These are worth a look. None of them stops you publishing, except an empty test.
            </p>
            <ul className="space-y-1.5">
              {warnings.map((warning) => (
                <li key={warning} className="ex-alert-warn">
                  {warning}
                </li>
              ))}
            </ul>
          </>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <a
            href={`/${test.public_id}`}
            target="_blank"
            rel="noreferrer"
            className="ex-btn-default"
          >
            Preview the exam
          </a>
          <button type="button" className="ex-btn-default" onClick={() => window.print()}>
            Print
          </button>
        </div>
        <p className="ex-hint">A preview does not record a result.</p>
      </Panel>

      <Panel title="Who can attend">
        <Field label="Exam name" htmlFor="p-name" error={errors.name}>
          <input
            id="p-name"
            className="ex-input"
            value={name}
            maxLength={255}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>

        <Field
          label="Exam password"
          htmlFor="p-passcode"
          hint="Attenders must type this to open the paper. Required to publish."
          error={errors.passcode}
          className="mt-4"
        >
          <input
            id="p-passcode"
            className="ex-input"
            value={passcode}
            maxLength={128}
            autoComplete="off"
            onChange={(event) => setPasscode(event.target.value)}
          />
        </Field>

        <Field
          label="Attender names"
          htmlFor="p-roster"
          hint="One name per line. Only these people can start the exam, by typing their name as written here (capitals and spacing do not matter). Leave empty to let anyone with the password attend."
          error={errors.allowed_candidates}
          className="mt-4"
        >
          <textarea
            id="p-roster"
            className="ex-input"
            rows={5}
            value={roster}
            placeholder={'Asha Rao\nBen Lee'}
            onChange={(event) => setRoster(event.target.value)}
          />
        </Field>

        <Field
          label="Maximum number of attenders"
          htmlFor="p-cap"
          hint={`Blank for no limit. ${test.candidate_count} ${test.candidate_count === 1 ? 'person has' : 'people have'} attended so far.`}
          error={errors.max_candidates}
          className="mt-4"
        >
          <input
            id="p-cap"
            className="ex-input max-w-[140px]"
            inputMode="numeric"
            value={cap}
            onChange={(event) => setCap(event.target.value)}
          />
        </Field>

        {test.status !== 'draft' && (
          <div className="mt-4 flex items-center gap-3">
            <button
              type="button"
              className="ex-btn-default"
              disabled={busy}
              onClick={() => void saveAccess()}
            >
              Save changes
            </button>
            {saved && <span className="ex-hint !mt-0">Saved.</span>}
          </div>
        )}
      </Panel>

      <Panel title="Status">
        {test.status === 'draft' && (
          <>
            <p className="text-[14px]">
              This test is a draft. Nobody can take it until you publish it.
            </p>
            <button
              type="button"
              className="ex-btn-primary ex-btn-lg mt-3"
              disabled={busy || !canPublish}
              onClick={() => void act('publish')}
            >
              {busy ? 'Publishing…' : 'Publish'}
            </button>
            {!canPublish && (
              <p className="ex-hint">Add at least one question first.</p>
            )}
          </>
        )}

        {test.status === 'published' && (
          <>
            <Alert kind="ok">This test is published and accepting responses.</Alert>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className="ex-btn-default"
                disabled={busy}
                onClick={() => void act('close')}
              >
                Close the test
              </button>
              <button
                type="button"
                className="ex-btn-default"
                disabled={busy}
                onClick={() => void act('unpublish')}
              >
                Back to draft
              </button>
            </div>
            <p className="ex-hint">
              Closing stops new responses. Results already collected are kept either way.
            </p>
          </>
        )}

        {test.status === 'closed' && (
          <>
            <Alert kind="warn">This test is closed. Nobody can start it.</Alert>
            <button
              type="button"
              className="ex-btn-primary mt-3"
              disabled={busy}
              onClick={() => void act('reopen')}
            >
              Reopen the test
            </button>
          </>
        )}
      </Panel>

      {test.status !== 'draft' && (
        <Panel title="Distribute the URL">
          <p className="text-[14px]">Send this address to your candidates.</p>

          {/* The payoff of the whole builder, so it gets the biggest type on
              the page and a one-click copy. */}
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-brand/25 bg-brand-tint p-4">
            <code className="min-w-0 flex-1 break-all font-mono text-[16px] font-semibold text-brand-dark">
              {testUrl}
            </code>
            <button
              type="button"
              className={copied ? 'ex-btn-default shrink-0' : 'ex-btn-primary shrink-0'}
              onClick={() => void copyUrl()}
            >
              {copied ? '✓ Copied' : 'Copy link'}
            </button>
          </div>

          {test.passcode && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-[14px]">
              <span>They will also need the exam password:</span>
              <code className="ex-code text-[14px] font-semibold">{test.passcode}</code>
            </p>
          )}

          <p className="ex-hint mt-3">
            Nobody needs an account. They open the link, type their name
            {test.passcode && ' and the exam password'}, and begin.
            {test.allowed_candidates.length > 0 &&
              ` Only the ${test.allowed_candidates.length} listed name${test.allowed_candidates.length === 1 ? '' : 's'} can get in.`}
            {test.max_candidates && ` At most ${test.max_candidates} people can attend.`}
          </p>

          {test.response_limit !== null && (
            <Alert kind="info" className="mt-3">
              This free test accepts {test.response_limit} responses, and has had{' '}
              {test.response_count}. Archiving old results frees up room.
            </Alert>
          )}
        </Panel>
      )}
    </div>
  );
}
