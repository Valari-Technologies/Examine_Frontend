import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getTest, listQuestions } from '../api/tests';
import { Panel, Spinner, StatusBadge } from '../components/ui';
import { getAdminToken } from '../lib/adminTokens';
import type { Question, TestSettings } from '../types';
import { TakerFrame } from './TakeTest';
import ResultsTab from './admin/ResultsTab';

/**
 * The publisher's view of an exam, opened from My exams: who attended and
 * their marks, with the questions and answer key behind a button at the end.
 */
export default function PreviewTest() {
  const { publicId = '' } = useParams();
  const [test, setTest] = useState<TestSettings | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [showQuestions, setShowQuestions] = useState(false);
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
          <h1>Not available</h1>
          <p className="mt-2 text-sm text-muted">
            <Link to="/login">Sign in</Link> with the account that owns this exam, or open{' '}
            <Link to={`/${publicId}/admin`}>Admin</Link>.
          </p>
        </Panel>
      </TakerFrame>
    );
  }

  if (!test) {
    return (
      <TakerFrame publicId={publicId}>
        <Spinner label="Loading…" />
      </TakerFrame>
    );
  }

  return (
    <TakerFrame publicId={publicId}>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="mr-auto">{test.name}</h1>
        <StatusBadge status={test.status} />
        <Link to={`/${publicId}/admin`} className="ex-btn-default ex-btn-sm">
          Edit exam
        </Link>
      </div>

      <ResultsTab test={test} token={getAdminToken(publicId) ?? ''} />

      <div className="mt-6 flex justify-center">
        <button
          type="button"
          className="ex-btn-default"
          onClick={() => setShowQuestions((v) => !v)}
          aria-expanded={showQuestions}
        >
          {showQuestions ? 'Hide questions' : `View questions (${questions.length})`}
        </button>
      </div>

      {showQuestions && (
        <ol className="mt-4 space-y-4">
          {questions.map((question, index) => (
            <li key={question.id}>
              <Panel>
                <p className="text-[13px] text-muted">
                  {index + 1} · {question.is_graded ? `${Number(question.points)} pt` : '0 pt'}
                </p>
                <p className="mt-2 whitespace-pre-wrap font-medium">{question.prompt}</p>

                {question.options.length > 0 && (
                  <ul className="mt-3 space-y-1.5">
                    {question.options.map((option) => (
                      <li
                        key={option.id ?? option.order}
                        className={`rounded border px-3 py-2 text-[14px] ${
                          option.is_correct
                            ? 'border-green-600 bg-green-50 font-semibold'
                            : 'border-line'
                        }`}
                      >
                        {option.text}
                        {option.is_correct && <span className="ml-2 text-green-700">✓</span>}
                      </li>
                    ))}
                  </ul>
                )}

                {question.type === 'fill_blank' && (
                  <p className="mt-3 text-[14px] font-semibold">
                    ✓ {question.accepted_answers.join(' · ') || '—'}
                  </p>
                )}
              </Panel>
            </li>
          ))}
        </ol>
      )}
    </TakerFrame>
  );
}
