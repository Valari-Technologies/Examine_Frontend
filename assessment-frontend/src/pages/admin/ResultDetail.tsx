import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';
import { getResultDetail, saveScores } from '../../api/tests';
import { Alert, Meter, Panel, Spinner } from '../../components/ui';
import { formatDateTime, formatDuration, formatPercent, stateDisplay, tidyNumber } from '../../lib/format';
import type { AnswerPayload, ResponseDetail, ResultRow, TestSettings } from '../../types';

/**
 * One taker's paper, with the answer key and editable points.
 *
 * This is where essays get graded and where any automatic score can be
 * overridden. Edits are collected locally and sent in one PATCH on "Update
 * scores", because re-totalling the attempt on every keystroke would make the
 * running score jump around while the grader is still typing.
 */
export default function ResultDetail({
  test,
  token,
  attemptId,
  onBack,
}: {
  test: TestSettings;
  token: string;
  attemptId: number;
  onBack: () => void;
}) {
  const [attempt, setAttempt] = useState<ResultRow | null>(null);
  const [responses, setResponses] = useState<ResponseDetail[]>([]);
  const [edits, setEdits] = useState<Record<number, { points?: string; comment?: string }>>({});
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getResultDetail(test.public_id, token, attemptId);
      setAttempt(data.attempt);
      setResponses(data.responses);
      setEdits({});
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load this result.'));
    } finally {
      setLoading(false);
    }
  }, [test.public_id, token, attemptId]);

  useEffect(() => {
    void load();
  }, [load]);

  function edit(responseId: number, patch: { points?: string; comment?: string }) {
    setSaved(false);
    setEdits((previous) => ({ ...previous, [responseId]: { ...previous[responseId], ...patch } }));
  }

  async function commit() {
    const changes = Object.entries(edits).map(([id, patch]) => ({
      response: Number(id),
      ...(patch.points !== undefined
        ? { points_awarded: patch.points.trim() === '' ? null : patch.points.trim() }
        : {}),
      ...(patch.comment !== undefined ? { comment: patch.comment } : {}),
    }));
    if (!changes.length) return;

    setBusy(true);
    setFailure(null);
    try {
      const data = await saveScores(test.public_id, token, attemptId, changes);
      setAttempt(data.attempt);
      setResponses(data.responses);
      setEdits({});
      setSaved(true);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not save the scores.'));
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Spinner label="Loading result…" />;
  if (!attempt) {
    return (
      <div className="space-y-4">
        {failure && <Alert kind="error">{failure}</Alert>}
        <button type="button" className="ex-btn-default" onClick={onBack}>
          Go back
        </button>
      </div>
    );
  }

  const dirty = Object.keys(edits).length > 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-sm border border-line bg-soft font-serif text-[16px] text-brand"
          >
            {(attempt.taker_name || 'A').trim().charAt(0).toUpperCase()}
          </span>
          <div>
            <h2>{attempt.taker_name || 'Anonymous'}</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              {attempt.taker_identifier && <>id {attempt.taker_identifier} · </>}
              {formatDateTime(attempt.finished_at)} · took{' '}
              {formatDuration(attempt.duration_seconds)}
            </p>
          </div>
        </div>
        <button type="button" className="ex-btn-ghost" onClick={onBack}>
          <span aria-hidden="true">←</span>
          Back to results
        </button>
      </div>

      {failure && <Alert kind="error">{failure}</Alert>}
      {saved && <Alert kind="ok">Scores updated.</Alert>}
      {attempt.needs_grading && (
        <Alert kind="warn">
          This paper has answers waiting for a human. Put a number in the points box on each
          one, then press Update scores.
        </Alert>
      )}

      <Panel bodyClassName="p-4">
        <div className="flex flex-wrap items-center gap-4">
          <div
            className={`text-[30px] font-bold leading-none tracking-[-0.03em] ${
              attempt.passed === false ? 'text-red' : 'text-brand'
            }`}
          >
            {formatPercent(attempt.percent)}
          </div>
          <div className="min-w-[160px] flex-1">
            <Meter
              percent={Number(attempt.percent) || 0}
              tone={attempt.passed === false ? 'red' : 'brand'}
            />
            <p className="mt-2 text-[12px] text-muted">
              {tidyNumber(attempt.points_earned)} of {tidyNumber(attempt.points_possible)} points
            </p>
          </div>
          {attempt.passed !== null && (
            <span className={attempt.passed ? 'ex-badge-ok' : 'ex-badge-danger'}>
              {attempt.passed ? 'Pass' : 'Fail'}
            </span>
          )}
        </div>
      </Panel>

      <ol className="space-y-3">
        {responses.map((response, index) => (
          <li key={response.id}>
            <QuestionPaper
              response={response}
              index={index}
              edit={edits[response.id]}
              onEdit={(patch) => edit(response.id, patch)}
            />
          </li>
        ))}
      </ol>

      {/* Sticky: on a 20-question paper the Update button would otherwise sit
          a screen and a half below the answer being marked. */}
      <div
        className={`sticky bottom-4 flex flex-wrap items-center gap-2 rounded-lg border bg-white p-3 ${
          dirty ? 'animate-rise border-accent/50 shadow-lift' : 'border-line'
        }`}
      >
        <button
          type="button"
          className="ex-btn-primary"
          disabled={!dirty || busy}
          onClick={() => void commit()}
        >
          {busy ? 'Saving…' : 'Update scores'}
        </button>
        <button type="button" className="ex-btn-default" onClick={onBack}>
          Go back
        </button>
        {dirty && <span className="ex-badge-warn">Unsaved changes</span>}
      </div>
    </div>
  );
}

function QuestionPaper({
  response,
  index,
  edit,
  onEdit,
}: {
  response: ResponseDetail;
  index: number;
  edit?: { points?: string; comment?: string };
  onEdit: (patch: { points?: string; comment?: string }) => void;
}) {
  const display = stateDisplay(response.state);
  const pointsValue =
    edit?.points !== undefined
      ? edit.points
      : response.points_awarded === null
        ? ''
        : tidyNumber(response.points_awarded);

  return (
    <Panel
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span
            aria-hidden="true"
            className="font-serif text-[17px] leading-none text-accent-ink"
          >
            {index + 1}
          </span>
          <span>Question {index + 1}</span>
          <span className="ex-chip">
            <span aria-hidden="true" className={display.className}>
              {display.glyph}
            </span>
            {display.label}
          </span>
          {response.manually_scored && <span className="ex-badge-neutral">by hand</span>}
        </span>
      }
      action={
        <span className="flex items-center gap-1 text-xs font-normal">
          <label htmlFor={`points-${response.id}`} className="text-muted">
            Points
          </label>
          <input
            id={`points-${response.id}`}
            className="ex-input w-16 py-1 text-center"
            inputMode="decimal"
            value={pointsValue}
            placeholder="—"
            onChange={(event) => onEdit({ points: event.target.value })}
          />
          <span className="text-muted">/ {tidyNumber(response.question_points)}</span>
        </span>
      }
    >
      <p className="whitespace-pre-wrap">{response.question_prompt}</p>

      <div className="mt-3">
        <AnswerView response={response} />
      </div>

      {response.explanation && (
        <p className="mt-3 border-l-2 border-line pl-3 text-sm text-muted">
          <strong>Explanation:</strong> {response.explanation}
        </p>
      )}

      <div className="mt-3">
        <label className="ex-label text-xs" htmlFor={`comment-${response.id}`}>
          Your comment on this answer
        </label>
        <textarea
          id={`comment-${response.id}`}
          className="ex-input"
          rows={2}
          value={edit?.comment !== undefined ? edit.comment : response.comment}
          onChange={(event) => onEdit({ comment: event.target.value })}
        />
      </div>
    </Panel>
  );
}

/** The taker's answer, shown against the key. */
function AnswerView({ response }: { response: ResponseDetail }) {
  const answer = response.answer as AnswerPayload;

  if (response.question_type === 'fill_blank' || response.question_type === 'essay') {
    const text = (answer as { text?: string }).text ?? '';
    return (
      <>
        <div className="ex-well text-[14px]">
          {text.trim() ? (
            <span className="whitespace-pre-wrap">{text}</span>
          ) : (
            <em className="text-muted">Left blank</em>
          )}
        </div>
        {response.question_type === 'fill_blank' && response.accepted_answers.length > 0 && (
          <p className="mt-1.5 text-xs text-muted">
            Accepted:{' '}
            {response.accepted_answers.map((accepted) => (
              <span key={accepted} className="ex-code mr-1">
                {accepted}
              </span>
            ))}
          </p>
        )}
      </>
    );
  }

  const chosen = new Set<number>(
    'options' in answer && Array.isArray(answer.options)
      ? answer.options
      : 'option' in answer && typeof answer.option === 'number'
        ? [answer.option]
        : [],
  );

  return (
    <ul className="space-y-1 text-sm">
      {response.options.map((option) => {
        const picked = chosen.has(option.id);
        return (
          <li key={option.id} className="flex items-start gap-2">
            <span
              aria-hidden="true"
              className={
                picked && option.is_correct
                  ? 'text-green'
                  : picked
                    ? 'text-red'
                    : option.is_correct
                      ? 'text-green'
                      : 'text-faint'
              }
            >
              {picked ? (option.is_correct ? '✓' : '✕') : option.is_correct ? '○' : '○'}
            </span>
            <span className={picked ? 'font-medium' : option.is_correct ? '' : 'text-muted'}>
              {option.text}
              {picked && <span className="ml-1.5 text-xs text-muted">(their answer)</span>}
              {!picked && option.is_correct && (
                <span className="ml-1.5 text-xs text-green">(correct answer)</span>
              )}
            </span>
          </li>
        );
      })}
      {chosen.size === 0 && <li className="text-xs text-muted">Left blank</li>}
    </ul>
  );
}
