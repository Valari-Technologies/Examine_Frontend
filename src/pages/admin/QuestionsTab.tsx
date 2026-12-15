import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, rowErrors } from '../../api/client';
import {
  createQuestion,
  deleteQuestion,
  listQuestions,
  reorderQuestions,
  updateQuestion,
  downloadQuestionTemplate,
  importQuestions,
} from '../../api/tests';
import { Alert, Check, EmptyState, Field, Modal, Panel, Spinner } from '../../components/ui';
import BankManager from '../BankManager';
import { tidyNumber } from '../../lib/format';
import BankPicker from './BankPicker';
import {
  QUESTION_TYPE_LABELS,
  type Question,
  type QuestionOption,
  type QuestionType,
  type TestSettings,
} from '../../types';

/** A question being edited, before it is valid enough to send. */
export interface Draft {
  id?: number;
  type: QuestionType;
  prompt: string;
  points: string;
  is_graded: boolean;
  explanation: string;
  accepted_answers: string[];
  case_sensitive: boolean;
  options: QuestionOption[];
}

const TYPE_ORDER: QuestionType[] = [
  'mc_one',
  'mc_many',
  'true_false',
  'fill_blank',
  'essay',
];

export function blankDraft(type: QuestionType = 'mc_one'): Draft {
  return {
    type,
    prompt: '',
    points: '1',
    is_graded: true,
    explanation: '',
    accepted_answers: [],
    case_sensitive: false,
    options: defaultOptions(type),
  };
}

/**
 * The starting choices for a type.
 *
 * True/False gets its two fixed options here rather than in the editor, because
 * the API rejects a True/False question that does not have exactly two — so the
 * user must never be able to reach that state by hand.
 */
function defaultOptions(type: QuestionType): QuestionOption[] {
  if (type === 'true_false') {
    return [
      { order: 0, text: 'True', is_correct: false },
      { order: 1, text: 'False', is_correct: false },
    ];
  }
  if (type === 'mc_one' || type === 'mc_many') {
    return [
      { order: 0, text: '', is_correct: false },
      { order: 1, text: '', is_correct: false },
    ];
  }
  return [];
}

export function toDraft(question: Question): Draft {
  return {
    id: question.id,
    type: question.type,
    prompt: question.prompt,
    points: tidyNumber(question.points),
    is_graded: question.is_graded,
    explanation: question.explanation,
    accepted_answers: question.accepted_answers ?? [],
    case_sensitive: question.case_sensitive,
    options: question.options.length ? question.options : defaultOptions(question.type),
  };
}

/** What the API takes for a draft — shared with the question bank. */
export function draftPayload(draft: Draft): Partial<Question> {
  return {
    type: draft.type,
    prompt: draft.prompt,
    points: draft.points === '' ? '0' : draft.points,
    is_graded: draft.is_graded,
    explanation: draft.explanation,
    accepted_answers: draft.accepted_answers.filter((a) => a.trim()),
    case_sensitive: draft.case_sensitive,
    options:
      draft.type === 'fill_blank' || draft.type === 'essay'
        ? []
        : draft.options.map((option, index) => ({ ...option, order: index })),
  };
}

export default function QuestionsTab({
  test,
  token,
  onCountChange,
}: {
  test: TestSettings;
  token: string;
  onCountChange: (count: number) => void;
}) {
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);
  const [failure, setFailure] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [managing, setManaging] = useState(false);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [imported, setImported] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [picking, setPicking] = useState(false);
  const [bankVersion, setBankVersion] = useState(0);

  function closeManager() {
    setManaging(false);
    setBankVersion((v) => v + 1); // the picker underneath shows the bank as edited
  }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listQuestions(test.public_id, token);
      setQuestions(data);
      onCountChange(data.length);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load the questions.'));
    } finally {
      setLoading(false);
    }
  }, [test.public_id, token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void load();
  }, [load]);

  const atLimit = test.question_limit !== null && questions.length >= test.question_limit;

  async function save(draft: Draft) {
    setFailure(null);
    const payload = draftPayload(draft);

    try {
      if (draft.id) {
        await updateQuestion(test.public_id, token, draft.id, payload);
      } else {
        await createQuestion(test.public_id, token, payload);
      }
      setEditing(null);
      await load();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not save the question.'));
    }
  }

  async function remove(question: Question) {
    if (
      !window.confirm(
        'Delete this question? Answers already given to it are also removed.',
      )
    ) {
      return;
    }
    try {
      await deleteQuestion(test.public_id, token, question.id);
      await load();
    } catch (error) {
      setFailure(errorMessage(error, 'Could not delete the question.'));
    }
  }

  async function move(index: number, direction: -1 | 1) {
    const next = [...questions];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setQuestions(next); // optimistic: the list should move the instant it is clicked
    try {
      const saved = await reorderQuestions(
        test.public_id,
        token,
        next.map((question) => question.id),
      );
      setQuestions(saved);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not reorder the questions.'));
      await load();
    }
  }

  /* ---------------- the spreadsheet route ---------------- */

  async function onTemplate() {
    setFailure(null);
    try {
      await downloadQuestionTemplate(test.public_id, token);
    } catch (error) {
      setFailure(errorMessage(error, 'Could not download the template.'));
    }
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared immediately, so picking the same file twice still fires a change.
    event.target.value = '';
    if (!file) return;

    setFailure(null);
    setImportErrors([]);
    setImported(null);

    // `accept` on the input is only a hint — every file picker has an "all
    // files" escape — so the rule is enforced here too, and again on the
    // server, which is the only place it is binding.
    if (!/\.csv$/i.test(file.name)) {
      setFailure(
        `“${file.name}” is not a CSV. Only .csv files can be imported — in Excel or ` +
          'Google Sheets choose File → Save As (or Download) → CSV, then import that.',
      );
      return;
    }

    setImporting(true);
    try {
      const result = await importQuestions(test.public_id, token, file);
      setQuestions(result.questions);
      onCountChange(result.questions.length);
      setImported(
        `Added ${result.created} question${result.created === 1 ? '' : 's'} from ${file.name}.`,
      );
    } catch (error) {
      setImportErrors(rowErrors(error));
      setFailure(errorMessage(error, 'Could not read that file.'));
    } finally {
      setImporting(false);
    }
  }

  if (loading) return <Spinner label="Loading questions…" />;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-line bg-white shadow-card">
        <div className="flex flex-wrap items-center gap-6 px-5 py-4">
          <div className="mr-auto flex items-center gap-6">
            <div>
              <p className="font-serif text-[30px] leading-none text-ink">{questions.length}</p>
              <p className="mt-1 text-[12px] uppercase tracking-wider text-muted">Questions</p>
            </div>
            <div className="h-10 w-px bg-line" aria-hidden="true" />
            <div>
              <p className="font-serif text-[30px] leading-none text-ink">
                {tidyNumber(test.total_points)}
              </p>
              <p className="mt-1 text-[12px] uppercase tracking-wider text-muted">Marks</p>
            </div>
          </div>
          <button
            type="button"
            className="ex-btn-primary ex-btn-lg"
            disabled={atLimit || editing !== null}
            onClick={() => setEditing(blankDraft())}
          >
            + New question
          </button>
        </div>

        <div className="grid border-t border-line sm:grid-cols-2">
          <button
            type="button"
            className="group flex items-center gap-3 px-5 py-3.5 text-left transition hover:bg-brand-tint/40 disabled:opacity-50 sm:border-r sm:border-line"
            disabled={atLimit || picking}
            onClick={() => setPicking(true)}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-brand-tint text-[18px]">
              📚
            </span>
            <span className="flex-1">
              <span className="block text-[15px] font-semibold text-ink">From question bank</span>
              <span className="block text-[13px] text-muted">Pick by subject or chapter</span>
            </span>
            <span className="text-muted transition group-hover:translate-x-0.5">›</span>
          </button>
          <div className="flex items-center gap-3 border-t border-line px-5 py-3.5 sm:border-t-0">
            <button
              type="button"
              className="group flex flex-1 items-center gap-3 text-left disabled:opacity-50"
              disabled={atLimit || importing}
              onClick={() => fileInput.current?.click()}
            >
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-tint text-[18px]">
                ⬆
              </span>
              <span className="flex-1">
                <span className="block text-[15px] font-semibold text-ink">
                  {importing ? 'Uploading…' : 'Upload a file'}
                </span>
                <span className="block text-[13px] text-muted">CSV spreadsheet</span>
              </span>
            </button>
            <button
              type="button"
              className="ex-btn-ghost ex-btn-sm"
              onClick={() => void onTemplate()}
            >
              Sample
            </button>
            <input
              ref={fileInput}
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(event) => void onFile(event)}
            />
          </div>
        </div>
      </div>

      {imported && <Alert kind="ok">{imported}</Alert>}

      {importErrors.length > 0 && (
        <Alert kind="error">
          <p className="font-semibold">Nothing was imported — fix these and try again.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            {importErrors.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Alert>
      )}

      {failure && importErrors.length === 0 && <Alert kind="error">{failure}</Alert>}


      {picking && (
        <Modal onClose={() => setPicking(false)} size="xl" label="Add from question bank">
          <BankPicker
            publicId={test.public_id}
            token={token}
            existing={questions}
            onClose={() => setPicking(false)}
            reloadKey={bankVersion}
            onOpenBank={() => setManaging(true)}
            onAdded={(next, message) => {
              setQuestions(next);
              onCountChange(next.length);
              setImported(message);
              setPicking(false);
            }}
          />
        </Modal>
      )}

      {managing && (
        <Modal onClose={closeManager} size="xl" label="Manage question bank">
          <div className="overflow-hidden rounded-xl border border-line bg-white shadow-pop">
            <div className="flex items-center gap-3 border-b border-line bg-gradient-to-r from-brand to-brand-dark px-6 py-4 text-white">
              <h2 className="mr-auto font-serif text-[22px] !text-white">Manage question bank</h2>
              <button type="button" className="ex-btn-default ex-btn-sm" onClick={closeManager}>
                Done
              </button>
            </div>
            <div className="p-5">
              <BankManager />
            </div>
          </div>
        </Modal>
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

      {questions.length === 0 ? (
        <Panel>
          <EmptyState title="No questions yet" icon="+">
            Add your first question to get started. You can rearrange them later.
          </EmptyState>
        </Panel>
      ) : (
        <ol className="space-y-3">
          {questions.map((question, index) => (
            <li key={question.id}>
              <Panel
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="font-serif text-[17px] leading-none text-accent-ink"
                    >
                      {index + 1}
                    </span>
                    <span className="ex-chip">{QUESTION_TYPE_LABELS[question.type]}</span>
                    <span className="ex-chip">
                      {tidyNumber(question.points)} pt
                      {Number(question.points) === 1 ? '' : 's'}
                    </span>
                    {!question.is_graded && (
                      <span className="ex-badge-neutral">ungraded</span>
                    )}
                  </span>
                }
                action={
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      className="ex-btn-ghost ex-btn-sm"
                      onClick={() => void move(index, -1)}
                      disabled={index === 0}
                      aria-label="Move up"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="ex-btn-ghost ex-btn-sm"
                      onClick={() => void move(index, 1)}
                      disabled={index === questions.length - 1}
                      aria-label="Move down"
                    >
                      ↓
                    </button>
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
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed">
                  {question.prompt || <em className="text-muted">No question text</em>}
                </p>
                <QuestionAnswerSummary question={question} />
              </Panel>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The read-only answer-key summary under each question in the list. */
export function QuestionAnswerSummary({ question }: { question: Question }) {
  if (question.type === 'essay') {
    return <p className="ex-hint">Graded by hand on the Reports tab.</p>;
  }

  if (question.type === 'fill_blank') {
    return (
      <p className="ex-hint">
        Accepts:{' '}
        {question.accepted_answers.length
          ? question.accepted_answers.map((answer) => (
              <span key={answer} className="ex-code mr-1">
                {answer}
              </span>
            ))
          : '—'}
        {question.case_sensitive && ' (case sensitive)'}
      </p>
    );
  }

  return (
    <ul className="mt-3 space-y-1 text-[14px]">
      {question.options.map((option) => (
        <li key={option.id ?? option.order} className="flex gap-2">
          <span
            aria-hidden="true"
            className={option.is_correct ? 'text-green' : 'text-faint'}
          >
            {option.is_correct ? '✓' : '○'}
          </span>
          <span className={option.is_correct ? 'font-medium' : ''}>
            {option.text || <em className="text-muted">empty choice</em>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function QuestionEditor({
  draft,
  onChange,
  onCancel,
  onSave,
}: {
  draft: Draft;
  onChange: (next: Draft) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  function set<K extends keyof Draft>(key: K, value: Draft[K]) {
    onChange({ ...draft, [key]: value });
  }

  /**
   * Changing the type rewrites the options.
   *
   * Moving between choose-one and choose-many keeps what was typed, because the
   * choices are still meaningful. Anything else resets them, since a True/False
   * question must have exactly its two, and fill-in/essay have none.
   */
  function changeType(type: QuestionType) {
    const bothChoice =
      (draft.type === 'mc_one' || draft.type === 'mc_many') &&
      (type === 'mc_one' || type === 'mc_many');

    let options = bothChoice ? draft.options : defaultOptions(type);

    // Choose-one allows only one correct answer; drop the extras rather than
    // letting the server reject the save.
    if (type === 'mc_one' && options.filter((o) => o.is_correct).length > 1) {
      let seen = false;
      options = options.map((option) => {
        if (option.is_correct && !seen) {
          seen = true;
          return option;
        }
        return { ...option, is_correct: false };
      });
    }

    onChange({ ...draft, type, options });
  }

  function setOption(index: number, patch: Partial<QuestionOption>) {
    const options = draft.options.map((option, i) =>
      i === index ? { ...option, ...patch } : option,
    );
    set('options', options);
  }

  /** Choose-one and True/False are radio-like: picking one unpicks the rest. */
  function markCorrect(index: number, checked: boolean) {
    const exclusive = draft.type === 'mc_one' || draft.type === 'true_false';
    if (!exclusive) {
      setOption(index, { is_correct: checked });
      return;
    }
    set(
      'options',
      draft.options.map((option, i) => ({
        ...option,
        is_correct: i === index && checked,
      })),
    );
  }

  const isChoice =
    draft.type === 'mc_one' || draft.type === 'mc_many' || draft.type === 'true_false';
  const canEditChoices = draft.type === 'mc_one' || draft.type === 'mc_many';

  return (
    <Panel title={draft.id ? 'Edit question' : 'New question'}>
      <Field label="Question type" htmlFor="q-type">
        <select
          id="q-type"
          className="ex-select"
          value={draft.type}
          onChange={(event) => changeType(event.target.value as QuestionType)}
        >
          {TYPE_ORDER.map((type) => (
            <option key={type} value={type}>
              {QUESTION_TYPE_LABELS[type]}
            </option>
          ))}
        </select>
      </Field>

      <Field label="Question" htmlFor="q-prompt" className="mt-4">
        <textarea
          id="q-prompt"
          className="ex-input"
          rows={3}
          value={draft.prompt}
          onChange={(event) => set('prompt', event.target.value)}
          autoFocus
        />
      </Field>

      <div className="mt-4 grid gap-4 md:grid-cols-[120px_1fr]">
        <Field label="Points" htmlFor="q-points">
          <input
            id="q-points"
            className="ex-input"
            inputMode="decimal"
            value={draft.points}
            onChange={(event) => set('points', event.target.value)}
            disabled={!draft.is_graded}
          />
        </Field>
        <div className="flex items-end pb-1">
          <Check
            checked={!draft.is_graded}
            onChange={(next) => set('is_graded', !next)}
            label="Ungraded (survey question)"
            hint="Recorded, but worth nothing and never marked right or wrong."
          />
        </div>
      </div>

      {isChoice && (
        <div className="mt-4">
          <span className="ex-label">
            Answer choices
            {draft.is_graded && (
              <span className="ml-1 font-normal text-muted">
                — tick the {draft.type === 'mc_many' ? 'correct ones' : 'correct one'}
              </span>
            )}
          </span>

          <ul className="space-y-2">
            {draft.options.map((option, index) => (
              <li key={index} className="flex items-center gap-2">
                <input
                  type={draft.type === 'mc_many' ? 'checkbox' : 'radio'}
                  className="ex-checkbox"
                  checked={option.is_correct}
                  disabled={!draft.is_graded}
                  onChange={(event) => markCorrect(index, event.target.checked)}
                  aria-label={`Choice ${index + 1} is correct`}
                />
                <input
                  className="ex-input"
                  value={option.text}
                  placeholder={`Choice ${index + 1}`}
                  readOnly={draft.type === 'true_false'}
                  onChange={(event) => setOption(index, { text: event.target.value })}
                />
                {canEditChoices && draft.options.length > 2 && (
                  <button
                    type="button"
                    className="ex-btn-default ex-btn-sm"
                    onClick={() =>
                      set(
                        'options',
                        draft.options.filter((_, i) => i !== index),
                      )
                    }
                    aria-label={`Remove choice ${index + 1}`}
                  >
                    ✕
                  </button>
                )}
              </li>
            ))}
          </ul>

          {canEditChoices && (
            <button
              type="button"
              className="ex-btn-default ex-btn-sm mt-2"
              onClick={() =>
                set('options', [
                  ...draft.options,
                  { order: draft.options.length, text: '', is_correct: false },
                ])
              }
            >
              Add a choice
            </button>
          )}
        </div>
      )}

      {draft.type === 'fill_blank' && (
        <div className="mt-4">
          <Field
            label="Accepted answers"
            htmlFor="q-accepted"
            hint="One per line. Any one of them counts as correct."
          >
            <textarea
              id="q-accepted"
              className="ex-input"
              rows={3}
              value={draft.accepted_answers.join('\n')}
              onChange={(event) =>
                set('accepted_answers', event.target.value.split('\n'))
              }
            />
          </Field>
          <div className="mt-2">
            <Check
              checked={draft.case_sensitive}
              onChange={(next) => set('case_sensitive', next)}
              label="Case sensitive"
              hint="Off by default, so MITOCHONDRIA matches mitochondria."
            />
          </div>
        </div>
      )}

      {draft.type === 'essay' && (
        <Alert kind="info" className="mt-4">
          Essays cannot be graded automatically. They show as pending on the Reports tab
          until you score them by hand.
        </Alert>
      )}

      <Field
        label="Explanation"
        htmlFor="q-explanation"
        hint="Optional. Shown after submission, if the test is set to reveal explanations."
        className="mt-4"
      >
        <textarea
          id="q-explanation"
          className="ex-input"
          rows={2}
          value={draft.explanation}
          onChange={(event) => set('explanation', event.target.value)}
        />
      </Field>

      <div className="mt-5 flex gap-2">
        <button type="button" className="ex-btn-primary" onClick={onSave}>
          {draft.id ? 'Save question' : 'Add question'}
        </button>
        <button type="button" className="ex-btn-default" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Panel>
  );
}
