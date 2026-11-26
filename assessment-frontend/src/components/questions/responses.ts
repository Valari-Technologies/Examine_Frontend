import type { AnswerResponse, ExamQuestion, GradeState } from '@/types/exam';
import type { QuestionType } from '@/types/question';

/**
 * Helpers for reading and writing the typed `response` payload.
 *
 * The shape depends on the question type (see AnswerResponse), so every screen
 * that touches an answer would otherwise re-implement the same narrowing. These
 * functions are the only place that knows it.
 */

/** An empty response — what "seen but not answered" looks like. */
export const BLANK: AnswerResponse = {};

/** True when a response carries no answer at all. */
export function isBlank(response: AnswerResponse | null | undefined): boolean {
  if (!response) return true;
  if (response.option_ids?.length) return false;
  if (response.text?.trim()) return false;
  if (response.value !== undefined && response.value !== '') return false;
  if (response.pairs && Object.keys(response.pairs).length > 0) return false;
  if (response.order?.length) return false;
  if (response.file) return false;
  return true;
}

/** The option ids a choice response selects. */
export function selectedIds(response: AnswerResponse | null | undefined): number[] {
  return response?.option_ids ?? [];
}

/** Toggle one option, respecting whether the question allows several. */
export function toggleChoice(
  response: AnswerResponse | null | undefined,
  optionId: number,
  multiple: boolean,
): AnswerResponse {
  const current = selectedIds(response);
  if (!multiple) {
    // Re-clicking the selected option clears it, which is the only way to
    // un-answer a radio group.
    return current.includes(optionId) ? BLANK : { option_ids: [optionId] };
  }
  const next = current.includes(optionId)
    ? current.filter((id) => id !== optionId)
    : [...current, optionId];
  return next.length ? { option_ids: next } : BLANK;
}

/** The match chosen for one matching prompt, if any. */
export function pairedMatch(
  response: AnswerResponse | null | undefined,
  promptId: number,
): number | null {
  const pairs = response?.pairs ?? {};
  const found = pairs[String(promptId)];
  return typeof found === 'number' ? found : null;
}

/** Pair a prompt with a match, or clear it when `matchId` is null. */
export function setPair(
  response: AnswerResponse | null | undefined,
  promptId: number,
  matchId: number | null,
): AnswerResponse {
  const pairs = { ...(response?.pairs ?? {}) };
  if (matchId === null) {
    delete pairs[String(promptId)];
  } else {
    pairs[String(promptId)] = matchId;
  }
  return Object.keys(pairs).length ? { pairs } : BLANK;
}

/**
 * The working order for an ordering question: the student's arrangement if
 * they have made one, otherwise the order the items were delivered in.
 */
export function workingOrder(
  response: AnswerResponse | null | undefined,
  question: ExamQuestion,
): number[] {
  const delivered = (question.items ?? []).map((item) => item.id);
  const stored = response?.order ?? [];
  // Trust the delivered set, not the stored list: a question edited since the
  // answer was saved may have gained or lost items.
  const valid = stored.filter((id) => delivered.includes(id));
  const missing = delivered.filter((id) => !valid.includes(id));
  return [...valid, ...missing];
}

/** Move the item at `index` one place up or down. */
export function moveItem(order: number[], index: number, delta: number): number[] {
  const target = index + delta;
  if (target < 0 || target >= order.length) return order;
  const next = [...order];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

/** True when the type is answered by selecting from `choices`. */
export function isChoiceType(type: QuestionType): boolean {
  return type === 'mcq_single' || type === 'mcq_multi' || type === 'true_false';
}

/** True when the type is answered by typing prose. */
export function isTextType(type: QuestionType): boolean {
  return type === 'fill_blank' || type === 'short_answer' || type === 'essay';
}

export const GRADE_STATE_LABELS: Record<GradeState, string> = {
  correct: 'Correct',
  partial: 'Partially correct',
  incorrect: 'Wrong',
  unanswered: 'Not answered',
  pending_manual: 'Awaiting grading',
  answered_ungraded: 'Answered (not graded)',
  not_seen: 'Not asked',
};

/** Tailwind classes for a grade-state badge. */
export const GRADE_STATE_CLASSES: Record<GradeState, string> = {
  correct: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
  partial: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
  incorrect: 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300',
  unanswered: 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300',
  pending_manual: 'bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300',
  answered_ungraded: 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300',
  not_seen: 'bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400',
};

/**
 * Render a response as text, for summaries and review rows.
 *
 * Mirrors the backend's `response_to_text`, which is what `response_text`
 * already holds for stored answers — use this only when that is unavailable
 * (an in-progress answer, or the correct_response payload).
 */
export function responseToText(
  question: ExamQuestion,
  response: AnswerResponse | null | undefined,
): string {
  if (isBlank(response)) return '';
  const r = response as AnswerResponse;

  if (isChoiceType(question.question_type)) {
    const ids = selectedIds(r);
    return (question.choices ?? [])
      .filter((choice) => ids.includes(choice.id))
      .map((choice) => choice.text)
      .join(', ');
  }

  if (question.question_type === 'numeric') return r.value ?? '';

  if (question.question_type === 'matching') {
    const prompts = new Map((question.prompts ?? []).map((p) => [p.id, p.text]));
    const matches = new Map((question.matches ?? []).map((m) => [m.id, m.text]));
    return Object.entries(r.pairs ?? {})
      .map(([promptId, matchId]) => {
        const left = prompts.get(Number(promptId));
        const right = matches.get(Number(matchId));
        return left && right ? `${left} -> ${right}` : null;
      })
      .filter(Boolean)
      .join('; ');
  }

  if (question.question_type === 'ordering') {
    const items = new Map((question.items ?? []).map((i) => [i.id, i.text]));
    return (r.order ?? []).map((id) => items.get(id)).filter(Boolean).join(' > ');
  }

  if (question.question_type === 'file_upload') return r.file ?? '';

  return r.text ?? '';
}
