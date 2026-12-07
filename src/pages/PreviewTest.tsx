import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getTest, listQuestions } from '../api/tests';
import { Alert, Panel, Spinner, StatusBadge } from '../components/ui';
import { getAdminToken } from '../lib/adminTokens';
import type { Question, TestSettings } from '../types';
import { TakerFrame } from './TakeTest';

/**
 * The publisher's read-only view of their exam: every question in order, as a
 * candidate would meet it, with the answer key marked. Opened from My exams.
 * Publishers cannot sit their own exam, so this is how they check it.
 */
export default function PreviewTest() {
  const { publicId = '' } = useParams();
  const [test, setTest] = useState<TestSettings | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const token = getAdminToken(publicId) ?? '';
    Promise.all([getTest(publicId, token), listQuestions(publicId, token)])
      .then(([info, list]) => {
        setTest(info);
        setQuestions(list);
      })
      .catch(() => setFailed(true));
  }, [publicId]);

  if (failed) {
    return (
      <TakerFrame publicId={publicId}>
        <Panel>
          <h1>Preview unavailable</h1>
          <p className="mt-2 text-sm text-muted">
            Only the people who manage this exam can preview it.{' '}
            <Link to="/login">Sign in</Link> with the account that owns it, or open it from{' '}
            <Link to={`/${publicId}/admin`}>Admin</Link> with the exam password.
          </p>
        </Panel>
      </TakerFrame>
    );
  }

  if (!test) {
    return (
      <TakerFrame publicId={publicId}>
        <Spinner label="Loading preview…" />
      </TakerFrame>
    );
  }

  return (
    <TakerFrame publicId={publicId}>
      <Alert kind="warn" className="mb-5">
        Preview — this is what candidates see, with the answers marked. Nothing here is
        recorded, and as the publisher you cannot take this exam yourself.
      </Alert>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto">{test.name}</h1>
        <StatusBadge status={test.status} />
        <Link to={`/${publicId}/admin`} className="ex-btn-default ex-btn-sm">
          Edit exam
        </Link>
      </div>

      {questions.length === 0 ? (
        <Panel>
          <p className="text-sm text-muted">
            No questions yet. <Link to={`/${publicId}/admin`}>Add some</Link>.
          </p>
        </Panel>
      ) : (
        <ol className="space-y-4">
          {questions.map((question, index) => (
            <li key={question.id}>
              <Panel>
                <p className="ex-hint !mt-0">
                  Question {index + 1} · {question.type_label} ·{' '}
                  {question.is_graded ? `${Number(question.points)} pt` : 'ungraded'}
                </p>
                <p className="mt-2 whitespace-pre-wrap font-medium">{question.prompt}</p>

                {question.options.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {question.options.map((option) => (
                      <li
                        key={option.id ?? option.order}
                        className={`rounded border px-3 py-2 text-[14px] ${
                          option.is_correct ? 'border-green-600 bg-green-50 font-semibold' : 'border-line'
                        }`}
                      >
                        {option.text}
                        {option.is_correct && <span className="ml-2 text-green-700">✓ correct</span>}
                      </li>
                    ))}
                  </ul>
                )}

                {question.type === 'fill_blank' && (
                  <p className="mt-3 text-[14px]">
                    <strong>Accepted:</strong> {question.accepted_answers.join(' · ') || '—'}
                    {question.case_sensitive && ' (case-sensitive)'}
                  </p>
                )}
                {question.type === 'essay' && (
                  <p className="mt-3 text-[14px] text-muted">Written answer, marked by hand.</p>
                )}
                {question.explanation && (
                  <p className="ex-hint">Explanation: {question.explanation}</p>
                )}
              </Panel>
            </li>
          ))}
        </ol>
      )}
    </TakerFrame>
  );
}
