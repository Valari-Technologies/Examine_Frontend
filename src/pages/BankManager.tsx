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
import {
  Alert,
  ConfirmModal,
  EmptyState,
  Modal,
  Panel,
  PromptModal,
  Spinner,
} from '../components/ui';
import { tidyNumber } from '../lib/format';
import { QUESTION_TYPE_LABELS, type BankQuestion, type BankSubject } from '../types';
import BankImport, { type ImportTarget } from './BankImport';
import {
  QuestionAnswerSummary,
  QuestionEditor,
  blankDraft,
  draftPayload,
  toDraft,
  type Draft,
} from './admin/QuestionsTab';

type Dialog =
  | { kind: 'new-subject' }
  | { kind: 'new-chapter'; subjectId: number; subjectName: string }
  | { kind: 'rename'; what: 'subject' | 'chapter'; id: number; name: string }
  | { kind: 'delete'; what: 'subject' | 'chapter'; id: number; name: string }
  | { kind: 'import'; target: ImportTarget };

/**
 * The examiner's question bank: subjects on the left, each folding open to its
 * chapters; the chosen chapter's questions on the right. Upload a CSV into a
 * whole subject (rows name their chapter) or straight into one chapter.
 *
 * Opened from an exam's Questions tab, in a window, so it is there while an
 * exam is being built rather than in the site's navigation.
 */
export default function BankManager({ onChanged }: { onChanged?: () => void }) {
  const [subjects, setSubjects] = useState<BankSubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [chapterId, setChapterId] = useState<number | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [dialog, setDialog] = useState<Dialog | null>(null);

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
    setDialog(null);
    try {
      await action();
      await load();
      onChanged?.();
    } catch (error) {
      setFailure(errorMessage(error, message));
    }
  }

  function toggleSubject(id: number) {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setCollapsed(next);
  }

  const selected = subjects
    .flatMap((subject) => subject.chapters.map((chapter) => ({ subject, chapter })))
    .find(({ chapter }) => chapter.id === chapterId);

  const totalQuestions = subjects.reduce(
    (sum, s) => sum + s.chapters.reduce((n, c) => n + c.question_count, 0),
    0,
  );

  if (loading) return <Spinner label="Loading your bank…" />;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          {subjects.length} subject{subjects.length === 1 ? '' : 's'} ·{' '}
          {subjects.reduce((n, s) => n + s.chapters.length, 0)} chapters · {totalQuestions}{' '}
          questions
        </p>
        <span className="flex gap-2">
          <button
            type="button"
            className="ex-btn-default"
            onClick={() => setDialog({ kind: 'new-subject' })}
          >
            + Subject
          </button>
          <button
            type="button"
            className="ex-btn-primary"
            onClick={() => setDialog({ kind: 'import', target: { kind: 'any' } })}
          >
            Upload CSV
          </button>
        </span>
      </div>

      {notice && <Alert kind="ok">{notice}</Alert>}
      {failure && <Alert kind="error">{failure}</Alert>}

      {subjects.length === 0 ? (
        <Panel>
          <EmptyState title="Your bank is empty" icon="§">
            Add a subject and its chapters by hand, or upload a CSV and let each row’s chapter
            column sort it.
            <span className="mt-4 flex justify-center gap-2">
              <button
                type="button"
                className="ex-btn-default"
                onClick={() => setDialog({ kind: 'new-subject' })}
              >
                Add a subject
              </button>
              <button
                type="button"
                className="ex-btn-primary"
                onClick={() => setDialog({ kind: 'import', target: { kind: 'any' } })}
              >
                Upload CSV
              </button>
            </span>
          </EmptyState>
        </Panel>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[300px_1fr]">
          <nav className="space-y-3" aria-label="Subjects and chapters">
            {subjects.map((subject) => {
              const open = !collapsed.has(subject.id);
              const count = subject.chapters.reduce((n, c) => n + c.question_count, 0);
              return (
                <section key={subject.id} className="ex-panel overflow-hidden">
                  <header className="flex items-center gap-2 border-b border-line bg-page px-3 py-2.5">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      onClick={() => toggleSubject(subject.id)}
                      aria-expanded={open}
                    >
                      <span className="w-3 text-muted">{open ? '▾' : '▸'}</span>
                      <strong className="truncate font-serif text-[16px]">{subject.name}</strong>
                      <span className="ex-chip ml-auto shrink-0">{count}</span>
                    </button>
                  </header>

                  {open && (
                    <div className="p-2">
                      {subject.chapters.length === 0 && (
                        <p className="px-2 py-1 text-[13px] text-muted">No chapters yet.</p>
                      )}
                      <ul className="space-y-0.5">
                        {subject.chapters.map((chapter) => (
                          <li key={chapter.id}>
                            <button
                              type="button"
                              onClick={() => setChapterId(chapter.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1.5 text-left text-[14px] transition-colors ${
                                chapter.id === chapterId
                                  ? 'bg-brand text-white'
                                  : 'hover:bg-page'
                              }`}
                            >
                              <span className="truncate">{chapter.name}</span>
                              <span
                                className={
                                  chapter.id === chapterId ? 'text-white/80' : 'text-muted'
                                }
                              >
                                {chapter.question_count}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                      <div className="mt-2 flex flex-wrap gap-1 border-t border-line pt-2">
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm"
                          onClick={() =>
                            setDialog({
                              kind: 'new-chapter',
                              subjectId: subject.id,
                              subjectName: subject.name,
                            })
                          }
                        >
                          + Chapter
                        </button>
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm"
                          onClick={() =>
                            setDialog({ kind: 'import', target: { kind: 'subject', subject } })
                          }
                        >
                          Upload
                        </button>
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm"
                          onClick={() =>
                            setDialog({
                              kind: 'rename',
                              what: 'subject',
                              id: subject.id,
                              name: subject.name,
                            })
                          }
                        >
                          Rename
                        </button>
                        <button
                          type="button"
                          className="ex-btn-ghost ex-btn-sm hover:text-red"
                          onClick={() =>
                            setDialog({
                              kind: 'delete',
                              what: 'subject',
                              id: subject.id,
                              name: subject.name,
                            })
                          }
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              );
            })}
          </nav>

          <div>
            {selected ? (
              <ChapterQuestions
                key={selected.chapter.id}
                subjectName={selected.subject.name}
                chapterId={selected.chapter.id}
                chapterName={selected.chapter.name}
                onUpload={() =>
                  setDialog({
                    kind: 'import',
                    target: {
                      kind: 'chapter',
                      subject: selected.subject,
                      chapter: selected.chapter,
                    },
                  })
                }
                onRename={() =>
                  setDialog({
                    kind: 'rename',
                    what: 'chapter',
                    id: selected.chapter.id,
                    name: selected.chapter.name,
                  })
                }
                onDelete={() =>
                  setDialog({
                    kind: 'delete',
                    what: 'chapter',
                    id: selected.chapter.id,
                    name: selected.chapter.name,
                  })
                }
                onCountChange={() => {
                  void load();
                  onChanged?.();
                }}
              />
            ) : (
              <Panel>
                <EmptyState title="Pick a chapter" icon="§">
                  Choose a chapter on the left to see, add and edit its questions.
                </EmptyState>
              </Panel>
            )}
          </div>
        </div>
      )}

      {dialog?.kind === 'new-subject' && (
        <PromptModal
          title="New subject"
          placeholder="e.g. Physics"
          confirmLabel="Add subject"
          onCancel={() => setDialog(null)}
          onSubmit={(name) => void run(() => createSubject(name), 'Could not add the subject.')}
        />
      )}

      {dialog?.kind === 'new-chapter' && (
        <PromptModal
          title={`New chapter in ${dialog.subjectName}`}
          placeholder="e.g. Kinematics"
          confirmLabel="Add chapter"
          onCancel={() => setDialog(null)}
          onSubmit={(name) =>
            void run(async () => {
              const chapter = await createChapter(dialog.subjectId, name);
              setChapterId(chapter.id);
            }, 'Could not add the chapter.')
          }
        />
      )}

      {dialog?.kind === 'rename' && (
        <PromptModal
          title={`Rename ${dialog.what}`}
          initial={dialog.name}
          onCancel={() => setDialog(null)}
          onSubmit={(name) =>
            void run(
              () =>
                dialog.what === 'subject'
                  ? renameSubject(dialog.id, name)
                  : renameChapter(dialog.id, name),
              `Could not rename the ${dialog.what}.`,
            )
          }
        />
      )}

      {dialog?.kind === 'delete' && (
        <ConfirmModal
          title={`Delete ${dialog.what}`}
          onCancel={() => setDialog(null)}
          onConfirm={() => {
            const { what, id } = dialog;
            if (what === 'chapter' && chapterId === id) setChapterId(null);
            if (
              what === 'subject' &&
              subjects.find((s) => s.id === id)?.chapters.some((c) => c.id === chapterId)
            ) {
              setChapterId(null);
            }
            void run(
              () => (what === 'subject' ? deleteSubject(id) : deleteChapter(id)),
              `Could not delete the ${what}.`,
            );
          }}
        >
          Delete “{dialog.name}” and{' '}
          {dialog.what === 'subject' ? 'its chapters and all their questions' : 'its questions'}?
          Exams already built keep their copies.
        </ConfirmModal>
      )}

      {dialog?.kind === 'import' && (
        <Modal onClose={() => setDialog(null)} label="Upload questions">
          <BankImport
            subjects={subjects}
            target={dialog.target}
            onClose={() => setDialog(null)}
            onDone={(message, firstChapterId) => {
              setNotice(message);
              setDialog(null);
              if (firstChapterId !== null) setChapterId(firstChapterId);
              void load();
              onChanged?.();
            }}
          />
        </Modal>
      )}
    </div>
  );
}

function ChapterQuestions({
  subjectName,
  chapterId,
  chapterName,
  onUpload,
  onRename,
  onDelete,
  onCountChange,
}: {
  subjectName: string;
  chapterId: number;
  chapterName: string;
  onUpload: () => void;
  onRename: () => void;
  onDelete: () => void;
  onCountChange: () => void;
}) {
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [removing, setRemoving] = useState<BankQuestion | null>(null);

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
    setRemoving(null);
    try {
      await deleteBankQuestion(question.id);
      await load();
      onCountChange();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not delete the question.'));
    }
  }

  return (
    <div className="space-y-3">
      <div className="ex-panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <p className="ex-eyebrow">{subjectName}</p>
          <h2 className="truncate">{chapterName}</h2>
        </div>
        <span className="flex flex-wrap gap-1.5">
          <button type="button" className="ex-btn-ghost ex-btn-sm" onClick={onRename}>
            Rename
          </button>
          <button
            type="button"
            className="ex-btn-ghost ex-btn-sm hover:text-red"
            onClick={onDelete}
          >
            Delete
          </button>
          <button type="button" className="ex-btn-default ex-btn-sm" onClick={onUpload}>
            Upload CSV
          </button>
          <button
            type="button"
            className="ex-btn-primary ex-btn-sm"
            onClick={() => setEditing(blankDraft())}
          >
            + Question
          </button>
        </span>
      </div>

      {failure && <Alert kind="error">{failure}</Alert>}

      {loading ? (
        <Spinner label="Loading questions…" />
      ) : questions.length === 0 ? (
        <Panel>
          <EmptyState title="No questions in this chapter" icon="+">
            Add one, or upload a CSV straight into this chapter.
          </EmptyState>
        </Panel>
      ) : (
        <ol className="space-y-2">
          {questions.map((question, index) => (
            <li key={question.id} className="ex-panel p-4">
              <div className="flex items-start gap-3">
                <span className="font-serif text-[17px] leading-6 text-accent-ink">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                    {question.prompt}
                  </p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    <span className="ex-chip">{QUESTION_TYPE_LABELS[question.type]}</span>
                    <span className="ex-chip">{tidyNumber(question.points)} pts</span>
                  </div>
                  <QuestionAnswerSummary question={question} />
                </div>
                <span className="flex shrink-0 gap-1">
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
                    onClick={() => setRemoving(question)}
                  >
                    Delete
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}

      {editing && (
        <Modal onClose={() => setEditing(null)} label="Question">
          <QuestionEditor
            draft={editing}
            onChange={setEditing}
            onCancel={() => setEditing(null)}
            onSave={() => void save(editing)}
          />
        </Modal>
      )}

      {removing && (
        <ConfirmModal
          title="Delete question"
          onCancel={() => setRemoving(null)}
          onConfirm={() => void remove(removing)}
        >
          Delete this question from the bank? Exams that already use it keep their copies.
        </ConfirmModal>
      )}
    </div>
  );
}
