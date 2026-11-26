/**
 * Pure logic behind the question authoring editors: the draft shapes, the
 * starting rows for each question type, the client-side shape rules, and the
 * payload builders.
 *
 * Separate from QuestionAuthoring.tsx because that module only exports
 * components — mixing the two breaks React Fast Refresh, which the project
 * lints for.
 *
 * The validation here mirrors the server's rules in
 * apps/questions/serializers.py. It exists for the error message, not for the
 * guarantee: the server rejects a bad shape regardless.
 */
import {
  KEYED_TYPES,
  MANUALLY_GRADED_TYPES,
  OPTION_BASED_TYPES,
  PARTIAL_CREDIT_TYPES,
  type OptionRole,
  type Question,
  type QuestionAnswerKey,
  type QuestionType,
} from '@/types/question';

/** One option row being authored. `id` is absent for a row not yet saved. */
export interface OptionDraft {
  id?: number;
  role: OptionRole;
  text: string;
  is_correct: boolean;
  match_key: string;
  is_pinned: boolean;
}

export const EMPTY_ANSWER_KEY: QuestionAnswerKey = {
  accepted_values: [],
  case_sensitive: false,
  trim_whitespace: true,
  match_mode: 'exact',
  numeric_value: null,
  numeric_tolerance: '0',
  rubric: '',
};

let keySeq = 0;
/** A fresh, unique match_key for a new matching answer row. */
function newMatchKey(): string {
  keySeq += 1;
  return `k${Date.now().toString(36)}${keySeq}`;
}

export function blankOption(role: OptionRole): OptionDraft {
  return {
    role,
    text: '',
    is_correct: false,
    match_key: role === 'match' ? newMatchKey() : '',
    is_pinned: false,
  };
}

/** The starting option rows for a newly chosen question type. */
export function blankOptionsForType(type: QuestionType): OptionDraft[] {
  if (type === 'true_false') {
    return [
      { role: 'choice', text: 'True', is_correct: true, match_key: '', is_pinned: false },
      { role: 'choice', text: 'False', is_correct: false, match_key: '', is_pinned: false },
    ];
  }
  if (type === 'mcq_single' || type === 'mcq_multi') {
    return [0, 1, 2, 3].map(() => blankOption('choice'));
  }
  if (type === 'matching') {
    const matches = [blankOption('match'), blankOption('match')];
    const prompts = matches.map((match) => ({
      ...blankOption('prompt'),
      match_key: match.match_key,
    }));
    return [...prompts, ...matches];
  }
  if (type === 'ordering') {
    return [0, 1, 2].map(() => blankOption('sequence'));
  }
  return [];
}

/** Seed the editor from a saved question. */
export function optionsFromQuestion(question: Question): OptionDraft[] {
  return [...question.options]
    .sort((a, b) => a.order - b.order)
    .map((option) => ({
      id: option.id,
      role: option.role,
      text: option.text,
      is_correct: option.is_correct,
      match_key: option.match_key,
      is_pinned: option.is_pinned,
    }));
}

/**
 * Mirror of the server's shape rules, so an author is told what is missing
 * before the request goes out. The server still enforces all of this — this is
 * for the error message, not for the guarantee.
 */
export function validateDraft(
  type: QuestionType,
  options: OptionDraft[],
  answerKey: QuestionAnswerKey,
): string | null {
  const of = (role: OptionRole) => options.filter((o) => o.role === role);
  const filled = (role: OptionRole) => of(role).filter((o) => o.text.trim());

  if (type === 'mcq_single' || type === 'true_false') {
    if (filled('choice').length < 2) return 'Give at least two choices.';
    if (filled('choice').filter((o) => o.is_correct).length !== 1) {
      return 'Mark exactly one choice as correct.';
    }
  }

  if (type === 'mcq_multi') {
    if (filled('choice').length < 2) return 'Give at least two choices.';
    if (!filled('choice').some((o) => o.is_correct)) {
      return 'Mark at least one choice as correct.';
    }
  }

  if (type === 'matching') {
    const prompts = filled('prompt');
    const matches = filled('match');
    if (!prompts.length || !matches.length) {
      return 'A matching question needs at least one item and one answer.';
    }
    const keys = new Set(matches.map((m) => m.match_key));
    if (prompts.some((p) => !keys.has(p.match_key))) {
      return 'Every item needs its matching answer selected.';
    }
  }

  if (type === 'ordering' && filled('sequence').length < 2) {
    return 'An ordering question needs at least two items.';
  }

  if (type === 'fill_blank' && !answerKey.accepted_values.filter((v) => v.trim()).length) {
    return 'Give at least one accepted answer.';
  }

  if (type === 'numeric' && !answerKey.numeric_value) {
    return 'Give the numeric value the answer is checked against.';
  }

  return null;
}

/**
 * The payload fields for a question of this type.
 *
 * Rows are renumbered 1..n per role here — the server enforces one option per
 * (role, order), and rows added and removed during editing leave gaps.
 */
export function buildOptionPayload(type: QuestionType, options: OptionDraft[]) {
  if (!OPTION_BASED_TYPES.includes(type)) return undefined;

  const counters: Partial<Record<OptionRole, number>> = {};
  return options
    .filter((option) => option.text.trim())
    .map((option) => {
      const next = (counters[option.role] ?? 0) + 1;
      counters[option.role] = next;
      return {
        ...(option.id ? { id: option.id } : {}),
        role: option.role,
        order: next,
        text: option.text.trim(),
        // Only choice rows carry a key; the others would just be noise.
        is_correct: option.role === 'choice' ? option.is_correct : false,
        match_key: option.match_key,
        is_pinned: option.is_pinned,
      };
    });
}

/** The answer_key payload, or null when the type does not use one. */
export function buildAnswerKeyPayload(
  type: QuestionType,
  answerKey: QuestionAnswerKey,
): Partial<QuestionAnswerKey> | null {
  if (KEYED_TYPES.includes(type)) {
    return {
      accepted_values: answerKey.accepted_values
        .map((v) => v.trim())
        .filter(Boolean),
      case_sensitive: answerKey.case_sensitive,
      trim_whitespace: answerKey.trim_whitespace,
      match_mode: answerKey.match_mode,
      numeric_value: type === 'numeric' ? answerKey.numeric_value : null,
      numeric_tolerance: answerKey.numeric_tolerance || '0',
      rubric: '',
    };
  }
  if (MANUALLY_GRADED_TYPES.includes(type) && answerKey.rubric.trim()) {
    return { ...EMPTY_ANSWER_KEY, rubric: answerKey.rubric.trim() };
  }
  return null;
}

/** Whether this type offers a meaningful partial-credit choice. */
export function supportsPartialCredit(type: QuestionType): boolean {
  return PARTIAL_CREDIT_TYPES.includes(type);
}
