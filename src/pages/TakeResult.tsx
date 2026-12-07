import { Alert, Meter, Panel } from '../components/ui';
import { formatPercent, stateDisplay, tidyNumber } from '../lib/format';
import type { AnswerPayload, AttemptResult, AttemptResultItem } from '../types';
import { TakerFrame } from './TakeTest';

/**
 * The taker's result screen.
 *
 * Every section here is conditional on a setting the author chose, so an author
 * who reveals nothing gets a bare "your test has been submitted" and an author
 * who reveals everything gets a full marked paper. The component renders what
 * the payload contains and never infers the rest — the server has already
 * filtered it, and guessing here would leak what was deliberately withheld.
 */
export default function TakeResult({
  publicId,
  result,
}: {
  publicId: string;
  result: AttemptResult;
}) {
  return (
    <TakerFrame publicId={publicId}>
      <Panel className="animate-rise" bodyClassName="p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <span
            aria-hidden="true"
            className="mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-full bg-green/10 text-[16px] font-bold text-green"
          >
            ✓
          </span>
          <div>
            <h1 className="text-[24px]">{result.test_name}</h1>
            <p className="mt-1 text-[13px] text-muted">
              Submitted{result.taker_name && ` by ${result.taker_name}`}. Thank you.
            </p>
          </div>
        </div>

        {result.show_score && result.percent !== undefined && (
          <div className="mt-6 rounded-lg border border-line bg-soft p-6 text-center">
            <div
              className={`text-[44px] font-bold leading-none tracking-[-0.03em] ${
                result.passed === false ? 'text-red' : 'text-brand'
              }`}
            >
              {formatPercent(result.percent)}
            </div>
            <Meter
              className="mx-auto mt-4 max-w-xs"
              percent={Number(result.percent) || 0}
              tone={result.passed === false ? 'red' : 'brand'}
            />
            <div className="mt-3 text-[13px] text-muted">
              {tidyNumber(result.points_earned)} of {tidyNumber(result.points_possible)} points
            </div>
            {result.passed !== undefined && (
              <div className="mt-4">
                <span className={result.passed ? 'ex-badge-ok' : 'ex-badge-danger'}>
                  {result.passed ? 'Pass' : 'Fail'}
                </span>
              </div>
            )}
          </div>
        )}

        {result.needs_manual_grading && (
          <Alert kind="info" className="mt-4">
            Some of your answers need to be marked by hand, so this score is not final yet.
          </Alert>
        )}

        {result.result_message && (
          <p className="mt-4 whitespace-pre-wrap text-sm">{result.result_message}</p>
        )}

        {result.conclusion_text && (
          <p className="mt-4 whitespace-pre-wrap text-sm">{result.conclusion_text}</p>
        )}

        {!result.show_score && !result.show_responses && (
          <Alert kind="ok" className="mt-4">
            Your answers have been recorded. Results are not shown for this test.
          </Alert>
        )}
      </Panel>

      {result.show_responses && result.responses && result.responses.length > 0 && (
        <div className="mt-4 space-y-3">
          <h2>Your answers</h2>
          <ol className="space-y-3">
            {result.responses.map((item, index) => (
              <li key={item.question}>
                <ReviewCard item={item} index={index} />
              </li>
            ))}
          </ol>
        </div>
      )}
    </TakerFrame>
  );
}

function ReviewCard({ item, index }: { item: AttemptResultItem; index: number }) {
  const display = item.state ? stateDisplay(item.state) : null;
  const answer = item.answer as AnswerPayload;

  const chosen = new Set<number>(
    'options' in answer && Array.isArray(answer.options)
      ? answer.options
      : 'option' in answer && typeof answer.option === 'number'
        ? [answer.option]
        : [],
  );
  const correct = new Set(item.correct_options ?? []);
  const revealsKey = item.correct_options !== undefined || item.accepted_answers !== undefined;

  return (
    <Panel
      bodyClassName="p-4 sm:p-5"
      title={
        <span className="flex flex-wrap items-center gap-2.5">
          <span
            aria-hidden="true"
            className="font-serif text-[17px] leading-none text-accent-ink"
          >
            {index + 1}
          </span>
          <span>Question {index + 1}</span>
          {display && (
            <span className="ex-chip">
              <span aria-hidden="true" className={display.className}>
                {display.glyph}
              </span>
              {display.label}
            </span>
          )}
          {item.points_awarded !== undefined && item.points_awarded !== null && (
            <span className="ex-chip font-mono">
              {tidyNumber(item.points_awarded)} / {tidyNumber(item.points)}
            </span>
          )}
        </span>
      }
    >
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{item.prompt}</p>

      <div className="mt-3">
        {item.type === 'fill_blank' || item.type === 'essay' ? (
          <>
            <div className="ex-well text-[14px]">
              {'text' in answer && (answer.text ?? '').trim() ? (
                <span className="whitespace-pre-wrap">{answer.text}</span>
              ) : (
                <em className="text-muted">You left this blank</em>
              )}
            </div>
            {item.accepted_answers && item.accepted_answers.length > 0 && (
              <p className="mt-1.5 text-xs">
                <span className="text-muted">Accepted answers: </span>
                {item.accepted_answers.map((accepted) => (
                  <span key={accepted} className="ex-code mr-1">
                    {accepted}
                  </span>
                ))}
              </p>
            )}
          </>
        ) : (
          <ul className="space-y-1.5 text-[14px]">
            {item.options.map((option) => {
              const picked = chosen.has(option.id);
              const isKey = revealsKey && correct.has(option.id);
              return (
                <li key={option.id} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className={
                      picked && isKey
                        ? 'text-green'
                        : picked && revealsKey
                          ? 'text-red'
                          : isKey
                            ? 'text-green'
                            : 'text-faint'
                    }
                  >
                    {picked ? '●' : '○'}
                  </span>
                  <span className={picked ? 'font-medium' : isKey ? '' : 'text-muted'}>
                    {option.text}
                    {picked && <span className="ml-1.5 text-xs text-muted">(your answer)</span>}
                    {!picked && isKey && (
                      <span className="ml-1.5 text-xs text-green">(correct)</span>
                    )}
                  </span>
                </li>
              );
            })}
            {chosen.size === 0 && <li className="text-xs text-muted">You left this blank</li>}
          </ul>
        )}
      </div>

      {item.explanation && (
        <p className="mt-4 border-l-2 border-line pl-3 text-[14px] leading-relaxed">
          <strong>Explanation:</strong> {item.explanation}
        </p>
      )}

      {item.comment && (
        <p className="mt-4 border-l-2 border-brand pl-3 text-[14px] leading-relaxed">
          <strong>Comment:</strong> {item.comment}
        </p>
      )}
    </Panel>
  );
}
