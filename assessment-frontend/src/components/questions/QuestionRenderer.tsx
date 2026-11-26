import { ArrowDown, ArrowUp, FileUp, Info } from 'lucide-react';

import type { AnswerResponse, DeliveredOption, ExamQuestion } from '@/types/exam';

import {
  BLANK,
  isChoiceType,
  isTextType,
  moveItem,
  pairedMatch,
  selectedIds,
  setPair,
  toggleChoice,
  workingOrder,
} from './responses';

/**
 * Renders any question type for answering, and reports answers as a typed
 * `response` payload.
 *
 * One dispatcher instead of per-screen branching: the exam screen, the
 * teacher's preview and the review page all need to draw the same ten types,
 * and only the engine should know how a type is shaped.
 *
 * `correctResponse` turns on review mode — the key is highlighted and the
 * inputs go read-only. It is only ever passed on screens a student cannot
 * reach while sitting the paper.
 */
export interface QuestionRendererProps {
  question: ExamQuestion;
  response: AnswerResponse;
  onChange?: (response: AnswerResponse) => void;
  disabled?: boolean;
  /** Present on review screens; highlights the key. */
  correctResponse?: AnswerResponse | null;
}

const OPTION_LABELS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export function QuestionRenderer({
  question,
  response,
  onChange,
  disabled = false,
  correctResponse = null,
}: QuestionRendererProps) {
  const readOnly = disabled || !onChange;
  const emit = (next: AnswerResponse) => onChange?.(next);

  if (isChoiceType(question.question_type)) {
    return (
      <ChoiceInput
        question={question}
        response={response}
        onChange={emit}
        readOnly={readOnly}
        correctResponse={correctResponse}
      />
    );
  }

  if (isTextType(question.question_type)) {
    const isEssay = question.question_type === 'essay';
    return (
      <div className="space-y-2">
        {question.question_type === 'fill_blank' ? (
          <input
            type="text"
            value={response.text ?? ''}
            disabled={readOnly}
            onChange={(e) => emit(e.target.value ? { text: e.target.value } : BLANK)}
            placeholder="Type your answer"
            className="w-full rounded-lg border border-border bg-card p-3 text-sm disabled:opacity-70"
          />
        ) : (
          <textarea
            value={response.text ?? ''}
            disabled={readOnly}
            rows={isEssay ? 10 : 4}
            onChange={(e) => emit(e.target.value ? { text: e.target.value } : BLANK)}
            placeholder={isEssay ? 'Write your answer' : 'Type your answer'}
            className="w-full rounded-lg border border-border bg-card p-3 text-sm disabled:opacity-70"
          />
        )}
        <ManualGradingNote question={question} />
      </div>
    );
  }

  if (question.question_type === 'numeric') {
    return (
      <input
        // `text` rather than `number`: the value travels as a decimal string,
        // and a number input would let the browser reformat or round it.
        type="text"
        inputMode="decimal"
        value={response.value ?? ''}
        disabled={readOnly}
        onChange={(e) => emit(e.target.value ? { value: e.target.value } : BLANK)}
        placeholder="Enter a number"
        className="w-full max-w-xs rounded-lg border border-border bg-card p-3 text-sm disabled:opacity-70"
      />
    );
  }

  if (question.question_type === 'matching') {
    return (
      <MatchingInput
        question={question}
        response={response}
        onChange={emit}
        readOnly={readOnly}
        correctResponse={correctResponse}
      />
    );
  }

  if (question.question_type === 'ordering') {
    return (
      <OrderingInput
        question={question}
        response={response}
        onChange={emit}
        readOnly={readOnly}
        correctResponse={correctResponse}
      />
    );
  }

  if (question.question_type === 'file_upload') {
    return (
      <div className="space-y-2">
        <div className="flex items-center gap-2 rounded-lg border border-dashed border-border p-4 text-sm text-muted-foreground">
          <FileUp className="h-4 w-4 shrink-0" />
          {response.file ? (
            <span className="break-all">{response.file}</span>
          ) : (
            <span>File answers are not accepted on this screen yet.</span>
          )}
        </div>
        <ManualGradingNote question={question} />
      </div>
    );
  }

  return (
    <p className="text-sm text-muted-foreground">
      This question type cannot be displayed. Please tell your teacher.
    </p>
  );
}

function ManualGradingNote({ question }: { question: ExamQuestion }) {
  return (
    <div className="flex items-start gap-2 text-xs text-muted-foreground">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>
        This answer is marked by your teacher, so it will not be scored
        immediately.
        {question.rubric ? ` ${question.rubric}` : ''}
      </span>
    </div>
  );
}

/** Shared visual state for an option row. */
function optionClasses(selected: boolean, keyed: boolean, wrongPick: boolean): string {
  if (keyed) {
    return 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40';
  }
  if (wrongPick) {
    return 'border-rose-500 bg-rose-50 dark:bg-rose-950/40';
  }
  if (selected) {
    return 'border-primary bg-primary/5 ring-2 ring-primary';
  }
  return 'border-border bg-card hover:bg-accent/50';
}

interface InputProps {
  question: ExamQuestion;
  response: AnswerResponse;
  onChange: (response: AnswerResponse) => void;
  readOnly: boolean;
  correctResponse: AnswerResponse | null;
}

function ChoiceInput({ question, response, onChange, readOnly, correctResponse }: InputProps) {
  const choices = question.choices ?? [];
  const multiple = question.multiple ?? question.question_type === 'mcq_multi';
  const selected = selectedIds(response);
  const keyIds = correctResponse ? selectedIds(correctResponse) : [];
  const reviewing = correctResponse !== null;

  return (
    <div className="space-y-3">
      {multiple && !readOnly && (
        <p className="text-xs font-medium text-muted-foreground">
          Select all that apply.
        </p>
      )}
      {choices.map((choice, position) => {
        const isSelected = selected.includes(choice.id);
        const isKey = reviewing && keyIds.includes(choice.id);
        const isWrongPick = reviewing && isSelected && !isKey;

        return (
          <button
            key={choice.id}
            type="button"
            disabled={readOnly}
            onClick={() => onChange(toggleChoice(response, choice.id, multiple))}
            className={`w-full rounded-lg border p-4 text-left transition-colors disabled:cursor-default ${optionClasses(
              isSelected,
              isKey,
              isWrongPick,
            )}`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center text-xs font-bold ${
                  multiple ? 'rounded' : 'rounded-full'
                } ${
                  isSelected
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                }`}
              >
                {/* The badge follows the position on screen, so a student always
                    reads A, B, C down the page even when options are shuffled. */}
                {OPTION_LABELS[position] ?? position + 1}
              </span>
              <div className="flex-1">
                <span className="text-sm">{choice.text}</span>
                {choice.image && (
                  <img
                    src={choice.image}
                    alt=""
                    className="mt-2 max-h-32 rounded border object-contain"
                  />
                )}
              </div>
              {isKey && (
                <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  Correct
                </span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function MatchingInput({ question, response, onChange, readOnly, correctResponse }: InputProps) {
  const prompts = question.prompts ?? [];
  const matches = question.matches ?? [];
  const reviewing = correctResponse !== null;

  const label = (option: DeliveredOption | undefined) => option?.text ?? '--';
  const matchById = new Map(matches.map((m) => [m.id, m]));

  return (
    <div className="space-y-2">
      {!readOnly && (
        <p className="text-xs font-medium text-muted-foreground">
          Pick the matching answer for each item.
        </p>
      )}
      {prompts.map((prompt) => {
        const chosen = pairedMatch(response, prompt.id);
        const expected = reviewing ? pairedMatch(correctResponse, prompt.id) : null;
        const isRight = reviewing && chosen !== null && chosen === expected;
        const isWrong = reviewing && chosen !== null && chosen !== expected;

        return (
          <div
            key={prompt.id}
            className={`flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center ${optionClasses(
              false,
              isRight,
              isWrong,
            )}`}
          >
            <span className="flex-1 text-sm">{prompt.text}</span>
            <select
              value={chosen ?? ''}
              disabled={readOnly}
              onChange={(e) =>
                onChange(
                  setPair(response, prompt.id, e.target.value ? Number(e.target.value) : null),
                )
              }
              className="w-full rounded-md border border-border bg-card p-2 text-sm disabled:opacity-70 sm:w-56"
            >
              <option value="">— choose —</option>
              {matches.map((match) => (
                <option key={match.id} value={match.id}>
                  {match.text}
                </option>
              ))}
            </select>
            {isWrong && expected !== null && (
              <span className="text-xs text-emerald-700 dark:text-emerald-400">
                Answer: {label(matchById.get(expected))}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function OrderingInput({ question, response, onChange, readOnly, correctResponse }: InputProps) {
  const order = workingOrder(response, question);
  const itemsById = new Map((question.items ?? []).map((item) => [item.id, item]));
  const expected = correctResponse?.order ?? [];
  const reviewing = correctResponse !== null;

  const commit = (next: number[]) => onChange({ order: next });

  return (
    <div className="space-y-2">
      {!readOnly && (
        <p className="text-xs font-medium text-muted-foreground">
          Put these in the correct order, first at the top.
        </p>
      )}
      {order.map((id, index) => {
        const item = itemsById.get(id);
        const inRightPlace = reviewing && expected[index] === id;
        const inWrongPlace = reviewing && expected.length > 0 && expected[index] !== id;

        return (
          <div
            key={id}
            className={`flex items-center gap-3 rounded-lg border p-3 ${optionClasses(
              false,
              inRightPlace,
              inWrongPlace,
            )}`}
          >
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold text-muted-foreground">
              {index + 1}
            </span>
            <span className="flex-1 text-sm">{item?.text ?? '—'}</span>
            {!readOnly && (
              <div className="flex shrink-0 gap-1">
                <button
                  type="button"
                  aria-label="Move up"
                  disabled={index === 0}
                  onClick={() => commit(moveItem(order, index, -1))}
                  className="rounded border border-border p-1.5 disabled:opacity-40"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Move down"
                  disabled={index === order.length - 1}
                  onClick={() => commit(moveItem(order, index, 1))}
                  className="rounded border border-border p-1.5 disabled:opacity-40"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export default QuestionRenderer;
