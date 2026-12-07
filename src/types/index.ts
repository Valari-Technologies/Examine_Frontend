/** Shapes the API returns. Mirrors apps/quizzes and apps/taking serializers. */

export type QuestionType = 'mc_one' | 'mc_many' | 'true_false' | 'fill_blank' | 'essay';

export type TestStatus = 'draft' | 'published' | 'closed';

export type Pacing = 'all' | 'one';

/** Per-answer outcomes — the icons in the results grid. */
export type ResponseState =
  'correct' | 'partial' | 'incorrect' | 'pending' | 'answered' | 'blank' | 'not_seen';

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  mc_one: 'Multiple choice (choose one)',
  mc_many: 'Multiple choice (choose many)',
  true_false: 'True/False',
  fill_blank: 'Fill in the blank',
  essay: 'Essay',
};

export interface QuestionOption {
  id?: number;
  order: number;
  text: string;
  is_correct: boolean;
}

export interface Question {
  id: number;
  order: number;
  type: QuestionType;
  type_label: string;
  prompt: string;
  points: string;
  is_graded: boolean;
  explanation: string;
  accepted_answers: string[];
  case_sensitive: boolean;
  options: QuestionOption[];
  /** The bank question this was copied from, if any. */
  source?: number | null;
}

/* Question bank */

export interface BankChapter {
  id: number;
  subject: number;
  name: string;
  order: number;
  question_count: number;
}

export interface BankSubject {
  id: number;
  name: string;
  chapters: BankChapter[];
  created_at: string;
}

export type BankQuestion = Question & { chapter: number };

/**
 * How someone came to be administering an exam. `token` means they typed the
 * exam's password; the two account roles come from signing in.
 */
export type AdminRole = 'owner' | 'co_admin' | 'token';

export interface TestSettings {
  public_id: string;
  name: string;
  status: TestStatus;
  url_path: string;

  passcode: string;
  /** Attender names set at publish; empty means anyone with the password. */
  allowed_candidates: string[];
  require_name: boolean;
  require_identifier: boolean;

  time_limit_minutes: number | null;
  max_attempts: number | null;
  /** How many different people may sit it; null for no limit. */
  max_candidates: number | null;
  /** How many different people hold a place so far. */
  candidate_count: number;
  shuffle_questions: boolean;
  shuffle_options: boolean;
  pacing: Pacing;

  partial_credit: boolean;
  passing_percent: number | null;

  show_score: boolean;
  show_responses: boolean;
  show_correctness: boolean;
  show_correct_answer: boolean;
  show_explanation: boolean;

  intro_text: string;
  conclusion_text: string;
  pass_message: string;
  fail_message: string;

  opens_at: string | null;
  closes_at: string | null;

  question_count: number;
  total_points: string;
  question_limit: number | null;
  response_limit: number | null;
  response_count: number;
  is_open: boolean;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  /** Who is looking. Null only when the server had no request to judge by. */
  viewer_role: AdminRole | null;
}

export interface TestSummary {
  public_id: string;
  name: string;
  status: TestStatus;
  url_path: string;
  question_count: number;
  response_count: number;
  created_at: string;
  updated_at: string;
  /** Owned by the viewer, or shared with them by its owner. */
  role: 'owner' | 'co_admin' | null;
}

/** A person on an exam's administrator list. */
export interface AdminPerson {
  id: number;
  name: string;
  email: string;
  added_at?: string;
}

export interface AdministratorsPage {
  owner: AdminPerson | null;
  administrators: AdminPerson[];
  viewer_role: AdminRole | null;
}

/** What a taker may see before starting. Carries no answer key. */
export interface PublicTest {
  public_id: string;
  name: string;
  intro_text: string;
  requires_passcode: boolean;
  require_name: boolean;
  require_identifier: boolean;
  time_limit_minutes: number | null;
  question_count: number;
  total_points: string;
  is_open: boolean;
  closed_reason: string | null;
  candidate_limit: number | null;
  /** Null when there is no limit. Zero means full — to newcomers. */
  places_left: number | null;
  /** True when the signed-in account owns or co-administers the exam. */
  is_admin?: boolean;
}

/** A question as delivered to a taker — no `is_correct`, no accepted answers. */
export interface TakerQuestion {
  id: number;
  type: QuestionType;
  prompt: string;
  points: string;
  is_graded: boolean;
  options: { id: number; text: string }[];
}

/** The answer payloads the API accepts, by question type. */
export type AnswerPayload =
  | { option: number | null }
  | { options: number[] }
  | { text: string }
  | Record<string, never>;

export interface AttemptState {
  attempt_id: number;
  attempt_token?: string;
  status: 'in_progress' | 'submitted' | 'blocked';
  tab_switch_count: number;
  taker_name: string;
  started_at: string;
  seconds_remaining: number | null;
  pacing: Pacing;
  questions: TakerQuestion[];
  answers: { question: number; answer: AnswerPayload }[];
}

export interface AttemptResultItem {
  question: number;
  prompt: string;
  type: QuestionType;
  points: string;
  answer: AnswerPayload;
  options: { id: number; text: string }[];
  state?: ResponseState;
  points_awarded?: string | null;
  correct_options?: number[];
  accepted_answers?: string[];
  explanation?: string;
  comment?: string;
}

export interface AttemptResult {
  status: string;
  test_name: string;
  taker_name: string;
  conclusion_text: string;
  submitted_at: string | null;
  show_score: boolean;
  show_responses: boolean;
  needs_manual_grading: boolean;
  points_earned?: string;
  points_possible?: string;
  percent?: string;
  passed?: boolean;
  result_message?: string;
  responses?: AttemptResultItem[];
}

/** Results page */

export interface QuestionStateCell {
  question: number;
  state: ResponseState;
  points: string | null;
}

export interface ResultRow {
  id: number;
  taker_name: string;
  taker_identifier: string;
  status: 'in_progress' | 'submitted';
  points_earned: string | null;
  points_possible: string | null;
  percent: string | null;
  passed: boolean | null;
  started_at: string;
  finished_at: string | null;
  duration_seconds: number | null;
  tags: string[];
  is_archived: boolean;
  question_states: QuestionStateCell[];
  needs_grading: boolean;
}

export interface PerQuestionStat {
  question: number;
  order: number;
  prompt: string;
  type: QuestionType;
  points: string;
  answered: number;
  percent_correct: number | null;
}

export interface ResultStats {
  count: number;
  in_progress: number;
  score_avg: number | null;
  score_min: number | null;
  score_max: number | null;
  time_avg: number | null;
  time_min: number | null;
  time_max: number | null;
  histogram: { label: string; count: number }[];
  per_question: PerQuestionStat[];
}

export interface ResultsPage {
  stats: ResultStats;
  rows: ResultRow[];
  questions: {
    id: number;
    order: number;
    prompt: string;
    type: QuestionType;
    points: string;
  }[];
  total: number;
  page: number;
  page_size: number;
  all_tags: string[];
}

export interface ResponseDetail {
  id: number;
  question: number;
  question_prompt: string;
  question_type: QuestionType;
  question_order: number;
  question_points: string;
  answer: AnswerPayload;
  points_awarded: string | null;
  state: ResponseState;
  comment: string;
  manually_scored: boolean;
  explanation: string;
  options: { id: number; text: string; is_correct: boolean }[];
  accepted_answers: string[];
}

export interface Author {
  id: number;
  email: string;
  full_name: string;
  is_member: boolean;
  date_joined: string;
}
