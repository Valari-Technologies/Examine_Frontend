import { Alert, Panel } from '../components/ui';
import type { AttemptResult } from '../types';
import { TakerFrame } from './TakeTest';

/**
 * What a candidate sees after submitting: confirmation, nothing more.
 *
 * Scores, marked answers and the answer key belong to the exam's author, who
 * reads them on the Reports tab. The server sends the candidate only a
 * receipt, and this page shows only that.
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

        <Alert kind="ok" className="mt-5">
          Your answers have been recorded. Results are shared by the examiner — you will not see
          a score here.
        </Alert>

        {result.conclusion_text && (
          <p className="mt-4 whitespace-pre-wrap text-sm">{result.conclusion_text}</p>
        )}
      </Panel>
    </TakerFrame>
  );
}
