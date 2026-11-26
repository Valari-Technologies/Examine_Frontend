export type Difficulty = 'easy' | 'medium' | 'hard';

/**
 * The question formats the engine can deliver and score.
 *
 * These strings are the API contract — the backend's scoring registry
 * dispatches on them (see apps/questions/scoring.py).
 */
export type QuestionType =
  | 'mcq_single'
  | 'mcq_multi'
  | 'true_false'
  | 'fill_blank'
  | 'numeric'
  | 'matching'
  | 'ordering'
  | 'short_answer'
  | 'essay'
  | 'file_upload';

export type ScoringMode = 'all_or_nothing' | 'partial';

/** How an option row is interpreted, depending on the question's type. */
export type OptionRole = 'choice' | 'prompt' | 'match' | 'sequence';

export type AnswerMatchMode = 'exact' | 'contains' | 'regex';

/**
 * @deprecated The four-option a/b/c/d shape. Answers now travel as typed
 * `response` payloads keyed by real option ids; this remains only for the
 * legacy fields the API still echoes back.
 */
export type OptionKey = 'a' | 'b' | 'c' | 'd';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mcq_single: 'Multiple choice (choose one)',
  mcq_multi: 'Multiple choice (choose many)',
  true_false: 'True/False',
  fill_blank: 'Fill in the blank',
  numeric: 'Numeric',
  matching: 'Matching',
  ordering: 'Ordering',
  short_answer: 'Short answer',
  essay: 'Essay',
  file_upload: 'File upload',
};

/** Types whose answer rows live in `options`. */
export const OPTION_BASED_TYPES: QuestionType[] = [
  'mcq_single',
  'mcq_multi',
  'true_false',
  'matching',
  'ordering',
];

/** Types a machine cannot grade — a teacher enters the marks. */
export const MANUALLY_GRADED_TYPES: QuestionType[] = [
  'short_answer',
  'essay',
  'file_upload',
];

/** Types that need an answer key rather than option rows. */
export const KEYED_TYPES: QuestionType[] = ['fill_blank', 'numeric'];

/** Types where awarding part of the marks is meaningful. */
export const PARTIAL_CREDIT_TYPES: QuestionType[] = [
  'mcq_multi',
  'matching',
  'ordering',
];

/** Nested {id, name} used in list serializer for subject / chapter. */
export interface NamedRef {
  id: number;
  name: string;
}

/** One option row of a question. */
export interface QuestionOption {
  id: number;
  role: OptionRole;
  order: number;
  text: string;
  image: string | null;
  is_correct: boolean;
  /** Pairs a matching prompt with its answer row. */
  match_key: string;
  /** Stays in place when the test shuffles answer choices. */
  is_pinned: boolean;
}

/** An option being created or edited; `id` is absent for a new row. */
export type QuestionOptionDraft = Omit<QuestionOption, 'id' | 'image'> & {
  id?: number;
  image?: string | File | null;
};

/** The key for types whose answer is typed rather than selected. */
export interface QuestionAnswerKey {
  accepted_values: string[];
  case_sensitive: boolean;
  trim_whitespace: boolean;
  match_mode: AnswerMatchMode;
  numeric_value: string | null;
  numeric_tolerance: string;
  rubric: string;
}

/** Compact list representation returned by the list endpoint. */
export interface QuestionListItem {
  id: number;
  school: number;
  subject: NamedRef;
  chapter: NamedRef;
  lesson?: string;
  question_type: QuestionType;
  question_type_display: string;
  question_text: string;
  difficulty: Difficulty;
  marks: string;
  is_graded: boolean;
  option_count: number;
  is_active: boolean;
  created_at: string;
  /** @deprecated Only set for legacy four-option questions. */
  correct_option: OptionKey | '';
}

/** Full detail representation returned by the retrieve endpoint. */
export interface Question {
  id: number;
  school: number;
  subject: number;
  subject_name: string;
  chapter: number;
  chapter_name: string;
  lesson?: string;
  created_by: number | null;
  created_by_name: string | null;
  question_type: QuestionType;
  question_type_display: string;
  is_graded: boolean;
  scoring_mode: ScoringMode;
  question_text: string;
  question_image: string | null;
  options: QuestionOption[];
  answer_key: QuestionAnswerKey | null;
  explanation: string;
  difficulty: Difficulty;
  marks: string;
  negative_marks: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  /** @deprecated Mirror of the first four choices. Read `options`. */
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  option_a_image: string | null;
  option_b_image: string | null;
  option_c_image: string | null;
  option_d_image: string | null;
  correct_option: OptionKey | '';
}

/** Payload for creating / updating a question. */
export interface QuestionWriteRequest {
  subject: number;
  chapter: number;
  lesson?: string;
  question_type: QuestionType;
  is_graded?: boolean;
  scoring_mode?: ScoringMode;
  question_text: string;
  options?: QuestionOptionDraft[];
  answer_key?: Partial<QuestionAnswerKey> | null;
  explanation?: string;
  difficulty: Difficulty;
  marks: number;
  negative_marks: number;
  is_active: boolean;
  school?: number;
}
