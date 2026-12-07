import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { errorMessage } from '../../api/client';
import { addFromBank, listBankQuestions, listSubjects } from '../../api/tests';
import { Alert, Panel, Spinner } from '../../components/ui';
import { QUESTION_TYPE_LABELS, type BankQuestion, type BankSubject, type Question } from '../../types';

/**
 * Pull questions from the examiner's bank onto this exam.
 *
 * Any mix of subjects. Within a chapter, tick "Whole chapter" to take every
 * question in it, or open it and tick questions one by one. Questions already
 * on the exam from the bank are marked and skipped by the server.
 */
export default function BankPicker({
  publicId,
  token,
  existing,
  onAdded,
  onClose,
  onOpenBank,
}: {
  publicId: string;
  token: string;
  existing: Question[];
  onAdded: (questions: Question[], message: string) => void;
  onClose: () => void;
  onOpenBank?: () => void;
}) {
  const [subjects, setSubjects] = useState<BankSubject[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<number, BankQuestion[] | 'loading'>>({});
  const [wholeChapters, setWholeChapters] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);

  const onExam = new Set(existing.map((q) => q.source).filter((id): id is number => !!id));

  useEffect(() => {
    listSubjects()
      .then(setSubjects)
      .catch((error) => setFailure(errorMessage(error, 'Could not load your question bank.')));
  }, []);

  async function toggleOpen(chapterId: number) {
    if (open[chapterId]) {
      const next = { ...open };
      delete next[chapterId];
      setOpen(next);
      return;
    }
    setOpen({ ...open, [chapterId]: 'loading' });
    try {
      const questions = await listBankQuestions(chapterId);
      setOpen((current) => ({ ...current, [chapterId]: questions }));
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load that chapter.'));
    }
  }

  function toggle(set: Set<number>, id: number, update: (next: Set<number>) => void) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    update(next);
  }

  async function submit() {
    setBusy(true);
    setFailure(null);
    try {
      const result = await addFromBank(publicId, token, {
        question_ids: [...picked],
        chapter_ids: [...wholeChapters],
      });
      const skipped = result.skipped
        ? ` ${result.skipped} already on the exam ${result.skipped === 1 ? 'was' : 'were'} skipped.`
        : '';
      onAdded(
        result.questions,
        `Added ${result.added} question${result.added === 1 ? '' : 's'} from the bank.${skipped}`,
      );
    } catch (error) {
      setFailure(errorMessage(error, 'Could not add those questions.'));
    } finally {
      setBusy(false);
    }
  }

  const count = picked.size + wholeChapters.size;

  return (
    <Panel
      title="Add from question bank"
      action={
        <button type="button" className="ex-btn-ghost ex-btn-sm" onClick={onClose}>
          Close
        </button>
      }
    >
      {failure && (
        <Alert kind="error" className="mb-3">
          {failure}
        </Alert>
      )}

      {subjects === null ? (
        <Spinner label="Loading your bank…" />
      ) : subjects.length === 0 ? (
        <p className="text-[14px]">
          Your bank is empty.{' '}
          {onOpenBank ? (
            <button type="button" className="ex-btn-default ex-btn-sm" onClick={onOpenBank}>
              Open the question bank
            </button>
          ) : (
            <Link to="/bank">Open the question bank</Link>
          )}{' '}
          to add or upload subjects, chapters and questions.
        </p>
      ) : (
        <ul className="space-y-4">
          {subjects.map((subject) => (
            <li key={subject.id}>
              <strong className="font-serif text-[16px]">{subject.name}</strong>
              {subject.chapters.length === 0 && <p className="ex-hint">No chapters yet.</p>}
              <ul className="mt-1 space-y-1 border-l border-line pl-3">
                {subject.chapters.map((chapter) => {
                  const whole = wholeChapters.has(chapter.id);
                  const loaded = open[chapter.id];
                  return (
                    <li key={chapter.id}>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm"
                          onClick={() => void toggleOpen(chapter.id)}
                          aria-expanded={!!loaded}
                        >
                          {loaded ? '▾' : '▸'} {chapter.name}
                          <span className="ml-1 text-muted">({chapter.question_count})</span>
                        </button>
                        <label className="flex items-center gap-1.5 text-[13px]">
                          <input
                            type="checkbox"
                            className="ex-checkbox"
                            checked={whole}
                            disabled={chapter.question_count === 0}
                            onChange={() => toggle(wholeChapters, chapter.id, setWholeChapters)}
                          />
                          Whole chapter
                        </label>
                      </div>

                      {loaded === 'loading' && <Spinner label="Loading…" />}
                      {Array.isArray(loaded) && (
                        <ul className="mb-2 ml-6 mt-1 space-y-1">
                          {loaded.length === 0 && <li className="ex-hint">No questions.</li>}
                          {loaded.map((question) => {
                            const already = onExam.has(question.id);
                            return (
                              <li key={question.id}>
                                <label className="flex items-start gap-2 text-[14px]">
                                  <input
                                    type="checkbox"
                                    className="ex-checkbox mt-1"
                                    checked={whole || already || picked.has(question.id)}
                                    disabled={whole || already}
                                    onChange={() => toggle(picked, question.id, setPicked)}
                                  />
                                  <span>
                                    {question.prompt}{' '}
                                    <span className="ex-chip">
                                      {QUESTION_TYPE_LABELS[question.type]}
                                    </span>
                                    {already && (
                                      <span className="ex-badge-neutral ml-1">on this exam</span>
                                    )}
                                  </span>
                                </label>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          className="ex-btn-primary"
          disabled={busy || count === 0}
          onClick={() => void submit()}
        >
          {busy ? 'Adding…' : 'Add selected'}
        </button>
        <span className="ex-hint !mt-0">
          {wholeChapters.size > 0 &&
            `${wholeChapters.size} whole chapter${wholeChapters.size === 1 ? '' : 's'}`}
          {wholeChapters.size > 0 && picked.size > 0 && ' + '}
          {picked.size > 0 && `${picked.size} question${picked.size === 1 ? '' : 's'}`}
        </span>
      </div>
    </Panel>
  );
}
