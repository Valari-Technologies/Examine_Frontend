import { useRef, useState } from 'react';
import { errorMessage } from '../api/client';
import { createBankQuestion, createChapter, createSubject } from '../api/tests';
import { Alert, Panel } from '../components/ui';
import {
  bankTemplateCsv,
  groupByChapter,
  parseBankCsv,
  type ParsedBankRow,
} from '../lib/bankImport';
import { QUESTION_TYPE_LABELS, type BankSubject } from '../types';

const NEW_SUBJECT = 'new';

/**
 * Upload a CSV of questions into the bank. Each row names its chapter; the
 * file is split chapter by chapter, missing chapters are created, and the
 * questions land in the chapter they name.
 */
export default function BankImport({
  subjects,
  onClose,
  onDone,
}: {
  subjects: BankSubject[];
  onClose: () => void;
  onDone: (message: string, firstChapterId: number | null) => void;
}) {
  const [subjectChoice, setSubjectChoice] = useState<string>(
    subjects[0] ? String(subjects[0].id) : NEW_SUBJECT,
  );
  const [newSubjectName, setNewSubjectName] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<ParsedBankRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const groups = groupByChapter(rows);
  const busy = progress !== null;

  function downloadTemplate() {
    const blob = new Blob(['\uFEFF' + bankTemplateCsv()], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'examine-bank-template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  async function onFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFailure(null);
    setFileName(file.name);
    if (!/\.csv$/i.test(file.name)) {
      setRows([]);
      setErrors([
        `“${file.name}” is not a CSV. In Excel or Google Sheets choose Save As / Download → CSV.`,
      ]);
      return;
    }
    const parsed = parseBankCsv(await file.text());
    setRows(parsed.rows);
    setErrors(parsed.errors);
  }

  async function runImport() {
    setFailure(null);
    const total = rows.length;
    let done = 0;
    let firstChapterId: number | null = null;
    setProgress({ done, total });
    try {
      let subject: BankSubject | undefined;
      if (subjectChoice === NEW_SUBJECT) {
        const name = newSubjectName.trim();
        if (!name) throw new Error('Name the new subject.');
        subject = { ...(await createSubject(name)), chapters: [] };
      } else {
        subject = subjects.find((s) => String(s.id) === subjectChoice);
      }
      if (!subject) throw new Error('Pick a subject.');

      const existing = new Map(
        (subject.chapters ?? []).map((c) => [c.name.trim().toLowerCase(), c.id]),
      );
      for (const group of groups) {
        let chapterId = existing.get(group.name.toLowerCase());
        if (chapterId === undefined) {
          chapterId = (await createChapter(subject.id, group.name)).id;
          existing.set(group.name.toLowerCase(), chapterId);
        }
        firstChapterId ??= chapterId;
        for (const row of group.rows) {
          try {
            await createBankQuestion(chapterId, row.payload);
          } catch (error) {
            throw new Error(
              `Row ${row.line}: ${errorMessage(error, 'the server refused this question')}`,
            );
          }
          done++;
          setProgress({ done, total });
        }
      }
      onDone(
        `Imported ${total} question${total === 1 ? '' : 's'} into ${groups.length} chapter${
          groups.length === 1 ? '' : 's'
        } of ${subject.name}.`,
        firstChapterId,
      );
    } catch (error) {
      const message = error instanceof Error && !('isAxiosError' in error)
        ? error.message
        : errorMessage(error, 'Import failed.');
      setFailure(
        done > 0
          ? `${message} ${done} of ${total} questions were imported before this; remove them from the file before retrying.`
          : message,
      );
      if (done > 0) onDone(`Partially imported: ${done} of ${total}.`, firstChapterId);
    } finally {
      setProgress(null);
    }
  }

  return (
    <Panel
      title="Import questions"
      action={
        <button type="button" className="ex-btn-ghost ex-btn-sm" onClick={onClose} disabled={busy}>
          Close
        </button>
      }
    >
      <p className="text-[14px]">
        Upload a CSV with one question per row. The <span className="ex-code">chapter</span>{' '}
        column decides where each question goes; chapters that don’t exist yet are created.
      </p>
      <p className="ex-hint">
        Columns: chapter, type (mc_one, mc_many, true_false, fill_blank, essay), question,
        option_1…option_6, correct (option numbers like <span className="ex-code">1;3</span>,
        True/False, or accepted answers like <span className="ex-code">newton|N</span>), points,
        explanation.
      </p>

      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-[14px]">
          <span className="mb-1 block font-semibold">Subject</span>
          <select
            className="ex-input"
            value={subjectChoice}
            disabled={busy}
            onChange={(event) => setSubjectChoice(event.target.value)}
          >
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
            <option value={NEW_SUBJECT}>+ New subject…</option>
          </select>
        </label>
        {subjectChoice === NEW_SUBJECT && (
          <input
            className="ex-input max-w-xs"
            placeholder="New subject name"
            value={newSubjectName}
            maxLength={255}
            disabled={busy}
            onChange={(event) => setNewSubjectName(event.target.value)}
            aria-label="New subject name"
          />
        )}
        <button type="button" className="ex-btn-default" onClick={downloadTemplate}>
          Template
        </button>
        <button
          type="button"
          className="ex-btn-default"
          disabled={busy}
          onClick={() => fileInput.current?.click()}
        >
          Choose CSV
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(event) => void onFile(event)}
        />
        {fileName && <span className="ex-hint !mt-0">{fileName}</span>}
      </div>

      {errors.length > 0 && (
        <Alert kind="error" className="mt-4">
          <p className="font-semibold">Fix these and choose the file again — nothing was imported.</p>
          <ul className="mt-1 list-disc pl-5">
            {errors.slice(0, 20).map((line) => (
              <li key={line}>{line}</li>
            ))}
            {errors.length > 20 && <li>…and {errors.length - 20} more.</li>}
          </ul>
        </Alert>
      )}

      {failure && (
        <Alert kind="error" className="mt-4">
          {failure}
        </Alert>
      )}

      {errors.length === 0 && groups.length > 0 && (
        <div className="mt-4">
          <p className="font-semibold">
            {rows.length} question{rows.length === 1 ? '' : 's'} in {groups.length} chapter
            {groups.length === 1 ? '' : 's'}
          </p>
          <ul className="mt-2 space-y-2">
            {groups.map((group) => (
              <li key={group.name} className="border-l border-line pl-3">
                <strong>{group.name}</strong>{' '}
                <span className="text-muted">({group.rows.length})</span>
                <ul className="mt-1 space-y-0.5 text-[13px]">
                  {group.rows.slice(0, 5).map((row) => (
                    <li key={row.line} className="truncate">
                      <span className="ex-chip mr-1">
                        {QUESTION_TYPE_LABELS[row.payload.type!]}
                      </span>
                      {row.payload.prompt}
                    </li>
                  ))}
                  {group.rows.length > 5 && (
                    <li className="text-muted">…and {group.rows.length - 5} more</li>
                  )}
                </ul>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="ex-btn-primary mt-4"
            disabled={busy}
            onClick={() => void runImport()}
          >
            {progress ? `Importing ${progress.done}/${progress.total}…` : 'Import into bank'}
          </button>
        </div>
      )}
    </Panel>
  );
}
