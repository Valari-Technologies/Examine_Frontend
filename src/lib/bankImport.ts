import type { Question, QuestionType } from '../types';

/**
 * Bulk import for the question bank.
 *
 * Parsed in the browser and sent through the ordinary bank endpoints, so the
 * server needs nothing new. Every row names its chapter; rows are grouped by
 * chapter and missing chapters are created in the chosen subject.
 */

export const BANK_TEMPLATE_HEADERS = [
  'chapter',
  'type',
  'question',
  'option_1',
  'option_2',
  'option_3',
  'option_4',
  'option_5',
  'option_6',
  'correct',
  'points',
  'explanation',
] as const;

const TEMPLATE_ROWS: string[][] = [
  ['Kinematics', 'mc_one', 'SI unit of velocity?', 'm/s', 'm/s²', 'km', 'N', '', '', '1', '1', 'Distance over time.'],
  ['Kinematics', 'mc_many', 'Which are vectors?', 'Velocity', 'Speed', 'Displacement', 'Mass', '', '', '1;3', '2', ''],
  ['Dynamics', 'true_false', 'Force equals mass times acceleration.', '', '', '', '', '', '', 'True', '1', ''],
  ['Dynamics', 'fill_blank', 'The unit of force is the ____.', '', '', '', '', '', '', 'newton|N', '1', ''],
  ['Dynamics', 'essay', 'Explain Newton’s third law with an example.', '', '', '', '', '', '', '', '5', ''],
];

function csvCell(value: string) {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export function bankTemplateCsv() {
  return [BANK_TEMPLATE_HEADERS as readonly string[], ...TEMPLATE_ROWS]
    .map((row) => row.map(csvCell).join(','))
    .join('\r\n');
}

/** RFC 4180 CSV parse: quoted fields, doubled quotes, newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const src = text.replace(/^\uFEFF/, '');

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const TYPE_ALIASES: Record<string, QuestionType> = {
  mc_one: 'mc_one',
  mcq: 'mc_one',
  single: 'mc_one',
  'multiple choice': 'mc_one',
  mc_many: 'mc_many',
  multi: 'mc_many',
  multiple: 'mc_many',
  'multiple select': 'mc_many',
  true_false: 'true_false',
  tf: 'true_false',
  'true/false': 'true_false',
  truefalse: 'true_false',
  fill_blank: 'fill_blank',
  fill: 'fill_blank',
  'fill in the blank': 'fill_blank',
  blank: 'fill_blank',
  essay: 'essay',
  long: 'essay',
};

export interface ParsedBankRow {
  line: number;
  chapter: string;
  payload: Partial<Question>;
}

export interface ParsedBankFile {
  rows: ParsedBankRow[];
  errors: string[];
}

/** Turn "1;3", "A,C" or "a | c" into zero-based option indexes. */
function correctIndexes(value: string, optionCount: number): number[] | string {
  const parts = value.split(/[;,|]/).map((p) => p.trim()).filter(Boolean);
  const indexes: number[] = [];
  for (const part of parts) {
    let index: number;
    if (/^\d+$/.test(part)) index = Number(part) - 1;
    else if (/^[a-z]$/i.test(part)) index = part.toLowerCase().charCodeAt(0) - 97;
    else return `“${part}” in correct is not an option number (1, 2…) or letter (A, B…)`;
    if (index < 0 || index >= optionCount) return `correct option ${part} does not exist`;
    if (!indexes.includes(index)) indexes.push(index);
  }
  return indexes;
}

/**
 * With `fixedChapter`, every row goes to that chapter and the chapter column
 * may be left out altogether.
 */
export function parseBankCsv(text: string, fixedChapter?: string): ParsedBankFile {
  const table = parseCsv(text);
  const errors: string[] = [];
  const rows: ParsedBankRow[] = [];
  if (table.length < 2) return { rows, errors: ['The file has no question rows.'] };

  const header = table[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const col = (name: string) => header.indexOf(name);
  const questionCol = col('question') >= 0 ? col('question') : col('prompt');
  if (!fixedChapter && col('chapter') < 0) errors.push('Missing the “chapter” column.');
  if (questionCol < 0) errors.push('Missing the “question” column.');
  if (errors.length) return { rows, errors };

  const optionCols = header
    .map((h, i) => ({ h, i }))
    .filter(({ h }) => /^option_?\d+$/.test(h))
    .map(({ i }) => i);

  table.slice(1).forEach((cells, offset) => {
    const line = offset + 2;
    const get = (name: string) => {
      const i = col(name);
      return i >= 0 ? (cells[i] ?? '').trim() : '';
    };
    const fail = (message: string) => errors.push(`Row ${line}: ${message}.`);

    const chapter = fixedChapter ?? get('chapter');
    const prompt = (cells[questionCol] ?? '').trim();
    const rawType = get('type').toLowerCase() || 'mc_one';
    const type = TYPE_ALIASES[rawType];
    const correct = get('correct');
    const pointsRaw = get('points') || '1';

    if (!chapter) return fail('chapter is empty');
    if (!prompt) return fail('question is empty');
    if (!type) return fail(`unknown type “${rawType}”`);
    if (!/^\d+(\.\d+)?$/.test(pointsRaw)) return fail(`points “${pointsRaw}” is not a number`);

    const payload: Partial<Question> = {
      type,
      prompt,
      points: pointsRaw,
      is_graded: true,
      explanation: get('explanation'),
      accepted_answers: [],
      case_sensitive: false,
      options: [],
    };

    if (type === 'mc_one' || type === 'mc_many') {
      const texts = optionCols.map((i) => (cells[i] ?? '').trim()).filter(Boolean);
      if (texts.length < 2) return fail('multiple choice needs at least two options');
      const picked = correctIndexes(correct, texts.length);
      if (typeof picked === 'string') return fail(picked);
      if (picked.length === 0) return fail('say which option is correct');
      if (type === 'mc_one' && picked.length > 1) {
        return fail('choose-one questions take exactly one correct option');
      }
      payload.options = texts.map((text, order) => ({
        order,
        text,
        is_correct: picked.includes(order),
      }));
    } else if (type === 'true_false') {
      const truth = correct.toLowerCase();
      if (!['true', 'false', 't', 'f'].includes(truth)) return fail('correct must be True or False');
      const isTrue = truth.startsWith('t');
      payload.options = [
        { order: 0, text: 'True', is_correct: isTrue },
        { order: 1, text: 'False', is_correct: !isTrue },
      ];
    } else if (type === 'fill_blank') {
      const answers = correct.split('|').map((a) => a.trim()).filter(Boolean);
      if (answers.length === 0) return fail('fill in the blank needs accepted answers in correct');
      payload.accepted_answers = answers;
    }

    rows.push({ line, chapter, payload });
  });

  return { rows, errors };
}

/** Rows grouped by chapter name, keeping first-seen order. */
export function groupByChapter(rows: ParsedBankRow[]) {
  const groups = new Map<string, { name: string; rows: ParsedBankRow[] }>();
  for (const row of rows) {
    const key = row.chapter.toLowerCase();
    if (!groups.has(key)) groups.set(key, { name: row.chapter, rows: [] });
    groups.get(key)!.rows.push(row);
  }
  return [...groups.values()];
}
