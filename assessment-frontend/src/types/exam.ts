import type { OptionKey, QuestionType, ScoringMode } from './question';

export type ExamSessionStatus =
  | 'not_started'
  | 'started'
  | 'in_progress'
  | 'submitted'
  | 'evaluated'
  | 'published'
  | 'abandoned';
export type AntiCheatEventType = 'tab_switch' | 'fullscreen_exit' | 'copy_attempt' | 'focus_loss';

/**
 * How one answer came out. Mirrors the backend's GradeState.
 *
 * `not_seen` is distinct from `unanswered`: the student never received the
 * question (a pool drew others, or it was added after they sat the paper),
 * which is not the same as having left it blank.
 */
export type GradeState =
  | 'correct'
  | 'partial'
  | 'incorrect'
  | 'unanswered'
  | 'pending_manual'
  | 'answered_ungraded'
  | 'not_seen';

/** Brief student info nested in exam session detail. */
export interface ExamStudentBrief {
  id: number;
  /** Null when the student has no email on file — they sign in with a Student ID. */
  email: string | null;
  full_name: string;
}

/**
 * One option as delivered to a taker. No `is_correct` — the answer key is
 * never in a student's payload.
 */
export interface DeliveredOption {
  id: number;
  text: string;
  image: string | null;
  /** Present only on reviewer payloads (include_key). */
  is_correct?: boolean;
  match_key?: string;
  is_pinned?: boolean;
}

/**
 * A question as delivered for answering. The fields present depend on
 * `question_type`: choice types carry `choices`, matching carries `prompts`
 * and `matches`, ordering carries `items`, and typed-answer types carry none
 * of them.
 */
export interface ExamQuestion {
  id: number;
  question_type: QuestionType;
  question_text: string;
  question_image: string | null;
  is_graded: boolean;
  scoring_mode: ScoringMode;
  marks: number;
  order_number: number | null;
  /** mcq_single / mcq_multi / true_false */
  choices?: DeliveredOption[];
  /** True when more than one choice may be selected. */
  multiple?: boolean;
  /** matching: the left column. */
  prompts?: DeliveredOption[];
  /** matching: the right column, always delivered shuffled. */
  matches?: DeliveredOption[];
  /** ordering: the items to arrange, always delivered shuffled. */
  items?: DeliveredOption[];
  /** Guidance for whoever grades this by hand. */
  rubric?: string;
  /** Reviewer payloads only. */
  explanation?: string;
  answer_key?: Record<string, unknown>;
}

/**
 * A student's answer. One shape per question family; see
 * apps/questions/scoring.py for the canonical table.
 *
 * - choice types: `{ option_ids: [12] }`
 * - fill_blank / short_answer / essay: `{ text: 'Paris' }`
 * - numeric: `{ value: '3.14' }` (string: decimals, not floats)
 * - matching: `{ pairs: { '<promptId>': matchId } }`
 * - ordering: `{ order: [14, 12, 13] }`
 * - file_upload: `{ file: 'path' }`
 *
 * An empty object means "seen but not answered".
 */
export interface AnswerResponse {
  option_ids?: number[];
  text?: string;
  value?: string;
  pairs?: Record<string, number>;
  order?: number[];
  file?: string;
  /**
   * Only ever present on a `correct_response` for a fill-in-the-blank
   * question, which has a list of accepted answers rather than one.
   */
  accepted_values?: string[];
  /** Only on a numeric `correct_response`. */
  tolerance?: string;
}

/** Answer shape nested in session detail. */
export interface ExamAnswerBrief {
  id: number;
  question_id: number;
  question_text: string;
  question_type: QuestionType;
  response: AnswerResponse;
  response_text: string;
  time_spent_seconds: number;
  last_updated_at: string;
  /** @deprecated Null for every type except choose-one and true/false. */
  selected_option: OptionKey | null;
}

/** List serializer shape for exam sessions (evaluation dashboard row). */
export interface ExamSessionListItem {
  id: number;
  student: number;
  student_email: string | null;
  student_name: string;
  class_name: string | null;
  section_name: string | null;
  test: number;
  test_title: string;
  subject_name: string;
  lesson_name: string | null;
  assignment: number;
  status: ExamSessionStatus;
  started_at: string;
  submitted_at: string | null;
  time_remaining_seconds: number;
  obtained_marks: string | null;
  total_marks: string | null;
  percentage: string | null;
  result_id: number | null;
  is_published: boolean;
}

/**
 * One question row in the teacher answer-review payload.
 *
 * Extends the delivered question (with the key included) with what the student
 * answered and how it was graded.
 */
export interface ReviewQuestion extends ExamQuestion {
  question_id: number;
  response: AnswerResponse;
  response_text: string;
  correct_response: AnswerResponse;
  grade_state: GradeState;
  /** True while this answer still needs marks entered by hand. */
  pending_manual: boolean;
  marks_obtained: string;
  max_marks: string;
  /** @deprecated Use `response` / `grade_state`. */
  student_answer: OptionKey | null;
  correct_answer: OptionKey | '';
  is_correct: boolean;
}

/** GET /exam/sessions/{id}/review/ response. */
export interface SessionReview {
  session_id: number;
  status: ExamSessionStatus;
  student_name: string;
  test_title: string;
  subject_name: string;
  submitted_at: string | null;
  evaluated_at: string | null;
  result: {
    id: number;
    total_marks: string;
    obtained_marks: string;
    percentage: string;
    passed: boolean;
    is_published: boolean;
    correct_count: number;
    partial_count: number;
    wrong_count: number;
    unattempted_count: number;
    /** Above zero means the score shown is provisional. */
    pending_manual_count: number;
  };
  questions: ReviewQuestion[];
}

/** POST /exam/sessions/{id}/evaluate/ response. */
export interface EvaluateResponse {
  detail: string;
  session_id: number;
  status: ExamSessionStatus;
  obtained_marks: string;
  total_marks: string;
  percentage: string;
  passed: boolean;
}

/** Detail serializer shape for a single exam session. */
export interface ExamSessionDetail {
  id: number;
  student: ExamStudentBrief;
  test: number;
  test_title: string;
  test_duration_minutes: number;
  assignment: number;
  status: ExamSessionStatus;
  started_at: string;
  submitted_at: string | null;
  time_remaining_seconds: number;
  ip_address: string | null;
  browser_info: string;
  answers: ExamAnswerBrief[];
  questions: ExamQuestion[];
}

/** Kept for backward compat — the base model shape. */
export interface ExamSession {
  id: number;
  student: number;
  assignment: number;
  test: number;
  started_at: string;
  submitted_at: string | null;
  time_remaining_seconds: number;
  status: ExamSessionStatus;
  ip_address: string | null;
  browser_info: string;
}

export interface ExamAnswer {
  id: number;
  session: number;
  question: number;
  response: AnswerResponse;
  response_text: string;
  time_spent_seconds: number;
  last_updated_at: string;
  /** @deprecated */
  selected_option: OptionKey | null;
}

export interface AntiCheatLog {
  id: number;
  session: number;
  event_type: AntiCheatEventType;
  event_count: number;
  occurred_at: string;
}

/** Payload for save-answer endpoint. */
export interface SaveAnswerPayload {
  question_id: number;
  response: AnswerResponse;
  time_spent_seconds?: number;
  time_remaining_seconds?: number;
}

/** Response from save-answer endpoint. */
export interface SaveAnswerResponse {
  detail: string;
  question_id: number;
  response: AnswerResponse;
  time_remaining_seconds: number;
  /** @deprecated */
  selected_option: OptionKey | null;
}

/** Response from submit endpoint. */
export interface SubmitExamResponse {
  detail: string;
  session_id: number;
}

/** Response from cheat-event endpoint. */
export interface CheatEventResponse {
  detail: string;
  auto_submitted: boolean;
}
