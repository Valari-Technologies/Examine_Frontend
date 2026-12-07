import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api/client';
import {
  createBankQuestion,
  createChapter,
  createSubject,
  deleteBankQuestion,
  deleteChapter,
  deleteSubject,
  listBankQuestions,
  listSubjects,
  renameChapter,
  renameSubject,
  updateBankQuestion,
} from '../api/tests';
import Layout from '../components/Layout';
import BankImport from './BankImport';
import { Alert, EmptyState, Panel, Spinner } from '../components/ui';
import { tidyNumber } from '../lib/format';
import { QUESTION_TYPE_LABELS, type BankQuestion, type BankSubject } from '../types';
import {
  QuestionAnswerSummary,
  QuestionEditor,
  blankDraft,
  draftPayload,
  toDraft,
  type Draft,
} from './admin/QuestionsTab';

/**
 * The examiner's question bank.
 *
 * Any number of subjects, each with chapters, each chapter holding questions.
 * Exams draw from here on their Questions tab — one question at a time or a
 * whole chapter at once, from as many subjects as the paper needs.
 */
export default function QuestionBank() {
  const [subjects, setSubjects] = useState<BankSubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [chapterId, setChapterId] = useState<number | null>(null);
  const [newSubject, setNewSubject] = useState('');
  const [newChapter, setNewChapter] = useState<Record<number, string>>({});
  const [importOpen, setImportOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSubjects(await listSubjects());
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load your question bank.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(action: () => Promise<unknown>, message: string) {
    setFailure(null);
    try {
      await action();
      await load();
    } catch (error) {
      setFailure(errorMessage(error, message));
    }
  }

  async function addSubject(event: React.FormEvent) {
    event.preventDefault();
    if (!newSubject.trim()) return;
    await run(() => createSubject(newSubject.trim()), 'Could not add the subject.');
    setNewSubject('');
  }

  async function addChapter(event: React.FormEvent, subjectId: number) {
    event.preventDefault();
    const name = (newChapter[subjectId] ?? '').trim();
    if (!name) return;
    setFailure(null);
    try {
      const chapter = await createChapter(subjectId, name);
      setNewChapter({ ...newChapter, [subjectId]: '' });
      setChapterId(chapter.id);
      await load();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not add the chapter.'));
    }
  }

  function rename(kind: 'subject' | 'chapter', id: number, current: string) {
    const name = window.prompt(`Rename this ${kind}`, current)?.trim();
    if (!name || name === current) return;
    void run(
      () => (kind === 'subject' ? renameSubject(id, name) : renameChapter(id, name)),
      `Could not rename the ${kind}.`,
    );
  }

  function remove(kind: 'subject' | 'chapter', id: number, name: string) {
    const what = kind === 'subject' ? 'its chapters and all their questions' : 'its questions';
    if (!window.confirm(`Delete “${name}” and ${what}? Exams already built keep their copies.`)) {
      return;
    }
    if (kind === 'chapter' && chapterId === id) setChapterId(null);
    if (kind === 'subject' && subjects.find((s) => s.id === id)?.chapters.some((c) => c.id === chapterId)) {
      setChapterId(null);
    }
    void run(
      () => (kind === 'subject' ? deleteSubject(id) : deleteChapter(id)),
      `Could not delete the ${kind}.`,
    );
  }

  const selected = subjects
    .flatMap((subject) => subject.chapters.map((chapter) => ({ subject, chapter })))
    .find(({ chapter }) => chapter.id === chapterId);

  return (
    <Layout>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>Question bank</h1>
        <button
          type="button"
          className="ex-btn-primary"
          disabled={importOpen}
          onClick={() => {
            setNotice(null);
            setImportOpen(true);
          }}
        >
          Import questions
        </button>
      </div>
      <p className="ex-lede mt-2">
        Keep questions by subject and chapter. When you build an exam, pick them one by one or
        take a whole chapter.
      </p>

      {failure && (
        <Alert kind="error" className="mt-4">
          {failure}
        </Alert>
      )}

      {notice && (
        <Alert kind="ok" className="mt-4">
          {notice}
        </Alert>
      )}

      {importOpen && !loading && (
        <div className="mt-6">
          <BankImport
            subjects={subjects}
            onClose={() => setImportOpen(false)}
            onDone={(message, firstChapterId) => {
              setNotice(message);
              if (!message.startsWith('Partially')) setImportOpen(false);
              if (firstChapterId !== null) setChapterId(firstChapterId);
              void load();
            }}
          />
        </div>
      )}

      {loading ? (
        <Spinner label="Loading your bank…" />
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[320px_1fr]">
          <div className="space-y-4">
            <Panel title="Subjects">
              <form className="flex gap-2" onSubmit={(event) => void addSubject(event)}>
                <input
                  className="ex-input"
                  placeholder="New subject, e.g. Physics"
                  value={newSubject}
                  maxLength={255}
                  onChange={(event) => setNewSubject(event.target.value)}
                  aria-label="New subject name"
                />
                <button type="submit" className="ex-btn-primary shrink-0">
                  Add
                </button>
              </form>

              {subjects.length === 0 && (
                <p className="ex-hint mt-3">Add your first subject to start the bank.</p>
              )}

              <ul className="mt-4 space-y-4">
                {subjects.map((subject) => (
                  <li key={subject.id}>
                    <div className="flex items-center justify-between gap-2">
                      <strong className="font-serif text-[16px]">{subject.name}</strong>
                      <span className="flex gap-1">
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm"
                          onClick={() => rename('subject', subject.id, subject.name)}
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm hover:text-red"
                          onClick={() => remove('subject', subject.id, subject.name)}
                        >
                          Delete
                        </button>
                      </span>
                    </div>

                    <ul className="mt-1 space-y-0.5 border-l border-line pl-3">
                      {subject.chapters.map((chapter) => (
                        <li key={chapter.id} className="flex items-center gap-1">
                          <button
                            type="button"
                            className={
                              chapter.id === chapterId
                                ? 'ex-btn-default ex-btn-sm flex-1 justify-between'
                                : 'ex-btn-ghost ex-btn-sm flex-1 justify-between'
                            }
                            onClick={() => setChapterId(chapter.id)}
                          >
                            <span className="truncate">{chapter.name}</span>
                            <span className="text-muted">{chapter.question_count}</span>
                          </button>
                        </li>
                      ))}
                    </ul>

                    <form
                      className="mt-2 flex gap-2 pl-3"
                      onSubmit={(event) => void addChapter(event, subject.id)}
                    >
                      <input
                        className="ex-input"
                        placeholder="New chapter"
                        value={newChapter[subject.id] ?? ''}
                        maxLength={255}
                        onChange={(event) =>
                          setNewChapter({ ...newChapter, [subject.id]: event.target.value })
                        }
                        aria-label={`New chapter in ${subject.name}`}
                      />
                      <button type="submit" className="ex-btn-default ex-btn-sm shrink-0">
                        Add
                      </button>
                    </form>
                  </li>
                ))}
              </ul>
            </Panel>
          </div>

          <div>
            {selected ? (
              <ChapterQuestions
                key={selected.chapter.id}
                subjectName={selected.subject.name}
                chapterId={selected.chapter.id}
                chapterName={selected.chapter.name}
                onRename={() => rename('chapter', selected.chapter.id, selected.chapter.name)}
                onDelete={() => remove('chapter', selected.chapter.id, selected.chapter.name)}
                onCountChange={() => void load()}
              />
            ) : (
              <Panel>
                <EmptyState title="Pick a chapter" icon="§">
                  Choose a chapter on the left to see and add its questions.
                </EmptyState>
              </Panel>
            )}
          </div>
        </div>
      )}
    </Layout>
  );
}

function ChapterQuestions({
  subjectName,
  chapterId,
  chapterName,
  onRename,
  onDelete,
  onCountChange,
}: {
  subjectName: string;
  chapterId: number;
  chapterName: string;
  onRename: () => void;
  onDelete: () => void;
  onCountChange: () => void;
}) {
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);

  const load = useCallback(async () => {
    try {
      setQuestions(await listBankQuestions(chapterId));
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load the questions.'));
    } finally {
      setLoading(false);
    }
  }, [chapterId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function save(draft: Draft) {
    setFailure(null);
    try {
      if (draft.id) await updateBankQuestion(draft.id, draftPayload(draft));
      else await createBankQuestion(chapterId, draftPayload(draft));
      setEditing(null);
      await load();
      onCountChange();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not save the question.'));
    }
  }

  async function remove(question: BankQuestion) {
    if (!window.confirm('Delete this question from the bank? Exams keep their copies.')) return;
    try {
      await deleteBankQuestion(question.id);
      await load();
      onCountChange();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not delete the question.'));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="ex-eyebrow">{subjectName}</p>
          <h2>{chapterName}</h2>
        </div>
        <span className="flex gap-2">
          <button type="button" className="ex-btn-ghost ex-btn-sm" onClick={onRename}>
            Rename
          </button>
          <button
            type="button"
            className="ex-btn-ghost ex-btn-sm hover:text-red"
            onClick={onDelete}
          >
            Delete chapter
          </button>
          <button
            type="button"
            className="ex-btn-primary"
            disabled={editing !== null}
            onClick={() => setEditing(blankDraft())}
          >
            Add a question
          </button>
        </span>
      </div>

      {failure && <Alert kind="error">{failure}</Alert>}

      {editing && (
        <QuestionEditor
          draft={editing}
          onChange={setEditing}
          onCancel={() => setEditing(null)}
          onSave={() => void save(editing)}
        />
      )}

      {loading ? (
        <Spinner label="Loading questions…" />
      ) : questions.length === 0 && !editing ? (
        <Panel>
          <EmptyState title="No questions in this chapter" icon="+">
            Add questions here once, and reuse them in any exam.
          </EmptyState>
        </Panel>
      ) : (
        <ol className="space-y-3">
          {questions.map((question, index) => (
            <li key={question.id}>
              <Panel
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-serif text-[17px] leading-none text-accent-ink">
                      {index + 1}
                    </span>
                    <span className="ex-chip">{QUESTION_TYPE_LABELS[question.type]}</span>
                    <span className="ex-chip">{tidyNumber(question.points)} pts</span>
                  </span>
                }
                action={
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      className="ex-btn-default ex-btn-sm"
                      onClick={() => setEditing(toDraft(question))}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="ex-btn-ghost ex-btn-sm hover:bg-red/10 hover:text-red"
                      onClick={() => void remove(question)}
                    >
                      Delete
                    </button>
                  </span>
                }
              >
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{question.prompt}</p>
                <QuestionAnswerSummary question={question} />
              </Panel>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
