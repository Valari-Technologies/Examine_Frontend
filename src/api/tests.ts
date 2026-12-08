import api, { attemptAuth, testAuth } from './client';
import type {
  AdministratorsPage,
  BankChapter,
  BankQuestion,
  BankSubject,
  AnswerPayload,
  AttemptResult,
  AttemptState,
  Author,
  PublicTest,
  Question,
  ResponseDetail,
  ResultRow,
  ResultsPage,
  TestSettings,
  TestSummary,
} from '../types';

/* ------------------------------------------------------------------ */
/* Building                                                            */
/* ------------------------------------------------------------------ */

/** Start a new exam. Nothing is asked: it is named and secured at publish. */
export async function createTest(name = '') {
  const { data } = await api.post<{ test: TestSettings; admin_token: string }>('tests/', {
    ...(name.trim() ? { name: name.trim() } : {}),
  });
  return data;
}

/** Exchange a test's password for an admin token. */
export async function adminLogin(publicId: string, password: string) {
  const { data } = await api.post<{ admin_token: string; test: TestSettings }>(
    `tests/${publicId}/admin/`,
    { password },
  );
  return data;
}

export async function getTest(publicId: string, adminToken: string) {
  const { data } = await api.get<TestSettings>(`tests/${publicId}/`, {
    headers: testAuth(adminToken),
  });
  return data;
}

export async function updateTest(
  publicId: string,
  adminToken: string,
  patch: Partial<TestSettings>,
) {
  const { data } = await api.patch<TestSettings>(`tests/${publicId}/`, patch, {
    headers: testAuth(adminToken),
  });
  return data;
}

export async function deleteTest(publicId: string, adminToken: string) {
  await api.delete(`tests/${publicId}/`, { headers: testAuth(adminToken) });
}

export async function setStatus(
  publicId: string,
  adminToken: string,
  action: 'publish' | 'close' | 'reopen' | 'unpublish',
  fields: Partial<
    Pick<TestSettings, 'name' | 'passcode' | 'allowed_candidates' | 'max_candidates'>
  > = {},
) {
  const { data } = await api.post<TestSettings>(
    `tests/${publicId}/publish/`,
    { action, ...fields },
    { headers: testAuth(adminToken) },
  );
  return data;
}

export async function getWarnings(publicId: string, adminToken: string) {
  const { data } = await api.get<{ warnings: string[]; can_publish: boolean }>(
    `tests/${publicId}/warnings/`,
    { headers: testAuth(adminToken) },
  );
  return data;
}

/* ------------------------------------------------------------------ */
/* Questions                                                           */
/* ------------------------------------------------------------------ */

export async function listQuestions(publicId: string, adminToken: string) {
  const { data } = await api.get<Question[]>(`tests/${publicId}/questions/`, {
    headers: testAuth(adminToken),
  });
  return data;
}

export async function createQuestion(
  publicId: string,
  adminToken: string,
  payload: Partial<Question>,
) {
  const { data } = await api.post<Question>(`tests/${publicId}/questions/`, payload, {
    headers: testAuth(adminToken),
  });
  return data;
}

export async function updateQuestion(
  publicId: string,
  adminToken: string,
  id: number,
  payload: Partial<Question>,
) {
  const { data } = await api.patch<Question>(
    `tests/${publicId}/questions/${id}/`,
    payload,
    {
      headers: testAuth(adminToken),
    },
  );
  return data;
}

export async function deleteQuestion(publicId: string, adminToken: string, id: number) {
  await api.delete(`tests/${publicId}/questions/${id}/`, {
    headers: testAuth(adminToken),
  });
}

export async function reorderQuestions(
  publicId: string,
  adminToken: string,
  order: number[],
) {
  const { data } = await api.post<Question[]>(
    `tests/${publicId}/questions/reorder/`,
    { order },
    { headers: testAuth(adminToken) },
  );
  return data;
}

/* ------------------------------------------------------------------ */
/* Results                                                             */
/* ------------------------------------------------------------------ */

export async function getResults(
  publicId: string,
  adminToken: string,
  params: { search?: string; sort?: string; page?: number } = {},
) {
  const { data } = await api.get<ResultsPage>(`tests/${publicId}/results/`, {
    headers: testAuth(adminToken),
    params,
  });
  return data;
}

export async function getResultDetail(
  publicId: string,
  adminToken: string,
  attemptId: number,
) {
  const { data } = await api.get<{ attempt: ResultRow; responses: ResponseDetail[] }>(
    `tests/${publicId}/results/${attemptId}/`,
    { headers: testAuth(adminToken) },
  );
  return data;
}

export async function saveScores(
  publicId: string,
  adminToken: string,
  attemptId: number,
  changes: { response: number; points_awarded?: string | null; comment?: string }[],
) {
  const { data } = await api.patch<{ attempt: ResultRow; responses: ResponseDetail[] }>(
    `tests/${publicId}/results/${attemptId}/`,
    changes,
    { headers: testAuth(adminToken) },
  );
  return data;
}

export type BulkAction =
  | 'add_tags'
  | 'remove_tags'
  | 'archive'
  | 'unarchive'
  | 'delete'
  | 'restore'
  | 'delete_forever';

export async function bulkResults(
  publicId: string,
  adminToken: string,
  action: BulkAction,
  ids: number[],
  tags?: string[],
) {
  const { data } = await api.post<{ action: string; affected: number }>(
    `tests/${publicId}/results/bulk/`,
    { action, ids, tags },
    { headers: testAuth(adminToken) },
  );
  return data;
}

/**
 * Download a CSV.
 *
 * Fetched as a blob through axios rather than by pointing the browser at the
 * URL, because the export needs the X-Test-Token header and a plain navigation
 * cannot carry one.
 */
export async function downloadCsv(
  publicId: string,
  adminToken: string,
  grid: 'point' | 'response',
  search = '',
) {
  const response = await api.get(`tests/${publicId}/results/export/`, {
    headers: testAuth(adminToken),
    params: { grid, search },
    responseType: 'blob',
  });

  const url = URL.createObjectURL(response.data as Blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${publicId}-${grid}-grid.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/* ------------------------------------------------------------------ */
/* Taking                                                              */
/* ------------------------------------------------------------------ */

export async function getPublicTest(publicId: string) {
  const { data } = await api.get<PublicTest>(`t/${publicId}/`);
  return data;
}

export async function startAttempt(
  publicId: string,
  payload: { name?: string; identifier?: string; passcode?: string },
) {
  const { data } = await api.post<AttemptState & { attempt_token: string }>(
    `t/${publicId}/start/`,
    payload,
  );
  return data;
}

export async function getAttemptState(attemptToken: string) {
  const { data } = await api.get<AttemptState>('attempt/', {
    headers: attemptAuth(attemptToken),
  });
  return data;
}

export async function saveAnswer(
  attemptToken: string,
  question: number,
  answer: AnswerPayload,
) {
  const { data } = await api.post<{ saved: boolean; question: number }>(
    'attempt/answer/',
    { question, answer },
    { headers: attemptAuth(attemptToken) },
  );
  return data;
}

export async function submitAttempt(attemptToken: string) {
  const { data } = await api.post<AttemptResult>(
    'attempt/submit/',
    {},
    { headers: attemptAuth(attemptToken) },
  );
  return data;
}

export async function reportViolation(
  attemptToken: string,
  kind: 'tab_switch' | 'fullscreen_exit',
) {
  const { data } = await api.post<{
    blocked: boolean;
    tab_switch_count: number;
    status: 'in_progress' | 'submitted' | 'blocked';
  }>('attempt/violation/', { kind }, { headers: attemptAuth(attemptToken) });
  return data;
}

/* ------------------------------------------------------------------ */
/* Author accounts                                                     */
/* ------------------------------------------------------------------ */

export async function register(email: string, fullName: string, password: string) {
  const { data } = await api.post<{
    author: Author;
    tokens: { access: string; refresh: string };
  }>('auth/register/', { email, full_name: fullName, password });
  return data;
}

export async function login(email: string, password: string) {
  const { data } = await api.post<{
    author: Author;
    tokens: { access: string; refresh: string };
  }>('auth/login/', { email, password });
  return data;
}

export async function getMe() {
  const { data } = await api.get<Author>('auth/me/');
  return data;
}

export async function myTests(params: { q?: string; status?: string } = {}) {
  const { data } = await api.get<TestSummary[]>('tests/mine/', { params });
  return data;
}

/* ------------------------------------------------------------------ */
/* Writing a paper in a spreadsheet                                   */
/* ------------------------------------------------------------------ */

/** Download the CSV an author fills in to draft questions offline. */
export async function downloadQuestionTemplate(publicId: string, adminToken: string) {
  const response = await api.get(`tests/${publicId}/questions/template/`, {
    headers: testAuth(adminToken),
    responseType: 'blob',
  });

  const url = URL.createObjectURL(response.data as Blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'examine-question-template.csv';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Send a filled-in template back. Returns the whole question list, not just
 * the new rows, so the tab can replace its state rather than reconcile it.
 */
export async function importQuestions(publicId: string, adminToken: string, file: File) {
  const form = new FormData();
  form.append('file', file);

  // The shared instance defaults to application/json, and axios 1.x reacts to
  // that by serialising FormData into a JSON string — the file is dropped and
  // the server answers 415 "Unsupported media type". Naming multipart here
  // keeps the FormData intact; the browser still fills in the boundary.
  const { data } = await api.post<{ created: number; questions: Question[] }>(
    `tests/${publicId}/questions/import/`,
    form,
    { headers: { ...testAuth(adminToken), 'Content-Type': 'multipart/form-data' } },
  );
  return data;
}

/* ------------------------------------------------------------------ */
/* Co-administrators                                                  */
/* ------------------------------------------------------------------ */

export async function listAdministrators(publicId: string, adminToken: string) {
  const { data } = await api.get<AdministratorsPage>(
    `tests/${publicId}/administrators/`,
    {
      headers: testAuth(adminToken),
    },
  );
  return data;
}

export async function addAdministrator(
  publicId: string,
  adminToken: string,
  email: string,
) {
  const { data } = await api.post<AdministratorsPage>(
    `tests/${publicId}/administrators/`,
    { email },
    { headers: testAuth(adminToken) },
  );
  return data;
}

export async function removeAdministrator(
  publicId: string,
  adminToken: string,
  userId: number,
) {
  await api.delete(`tests/${publicId}/administrators/${userId}/`, {
    headers: testAuth(adminToken),
  });
}

/* ------------------------------------------------------------------ */
/* Question bank (the signed-in examiner's own)                       */
/* ------------------------------------------------------------------ */

export async function listSubjects() {
  const { data } = await api.get<BankSubject[]>('bank/subjects/');
  return data;
}

export async function createSubject(name: string) {
  const { data } = await api.post<BankSubject>('bank/subjects/', { name });
  return data;
}

export async function renameSubject(id: number, name: string) {
  const { data } = await api.patch<BankSubject>(`bank/subjects/${id}/`, { name });
  return data;
}

export async function deleteSubject(id: number) {
  await api.delete(`bank/subjects/${id}/`);
}

export async function createChapter(subjectId: number, name: string) {
  const { data } = await api.post<BankChapter>(`bank/subjects/${subjectId}/chapters/`, {
    name,
  });
  return data;
}

export async function renameChapter(id: number, name: string) {
  const { data } = await api.patch<BankChapter>(`bank/chapters/${id}/`, { name });
  return data;
}

export async function deleteChapter(id: number) {
  await api.delete(`bank/chapters/${id}/`);
}

export async function listBankQuestions(chapterId: number) {
  const { data } = await api.get<BankQuestion[]>(`bank/chapters/${chapterId}/questions/`);
  return data;
}

export async function createBankQuestion(chapterId: number, payload: Partial<Question>) {
  const { data } = await api.post<BankQuestion>(
    `bank/chapters/${chapterId}/questions/`,
    payload,
  );
  return data;
}

export async function updateBankQuestion(id: number, payload: Partial<Question>) {
  const { data } = await api.patch<BankQuestion>(`bank/questions/${id}/`, payload);
  return data;
}

export async function deleteBankQuestion(id: number) {
  await api.delete(`bank/questions/${id}/`);
}

export interface BankImportResult {
  created: number;
  chapters_created: string[];
  by_chapter: Record<string, number>;
  subject: BankSubject;
}

/**
 * Upload a bank CSV into a subject in one request. The server files each row
 * under the chapter it names (creating missing chapters) and saves all of it
 * or none of it.
 */
export async function importBankCsv(subjectId: number, file: File) {
  const form = new FormData();
  form.append('file', file);
  // Multipart named explicitly; see importQuestions for why.
  const { data } = await api.post<BankImportResult>(`bank/subjects/${subjectId}/import/`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

/** Copy bank questions onto an exam: single questions, whole chapters, or both. */
export async function addFromBank(
  publicId: string,
  adminToken: string,
  picks: { question_ids: number[]; chapter_ids: number[] },
) {
  const { data } = await api.post<{ added: number; skipped: number; questions: Question[] }>(
    `tests/${publicId}/questions/from-bank/`,
    picks,
    { headers: testAuth(adminToken) },
  );
  return data;
}

/** Upload a bank CSV straight into one chapter; any chapter column is ignored. */
export async function importChapterCsv(chapterId: number, file: File) {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post<BankImportResult>(`bank/chapters/${chapterId}/import/`, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}
