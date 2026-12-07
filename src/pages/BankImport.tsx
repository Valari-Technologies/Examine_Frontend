import { useRef, useState } from 'react';
import { errorMessage } from '../api/client';
import { createSubject, importBankCsv, importChapterCsv } from '../api/tests';
import { Alert, Panel } from '../components/ui';
import {
  bankTemplateCsv,
  groupByChapter,
  parseBankCsv,
  type ParsedBankRow,
} from '../lib/bankImport';
import { QUESTION_TYPE_LABELS, type BankChapter, type BankSubject } from '../types';

const NEW_SUBJECT = 'new';

/** Where an upload goes. */
export type ImportTarget =
  | { kind: 'any' }
  | { kind: 'subject'; subject: BankSubject }
  | { kind: 'chapter'; subject: BankSubject; chapter: BankChapter };

/**
 * Upload a CSV of questions into the bank, subject-wise or chapter-wise.
 *
 * Subject-wise, each row's chapter column decides where it goes and missing
 * chapters are created. Chapter-wise, every row lands in that chapter and the
 * column may be left out. The browser previews the split; the server saves the
 * whole file in one request, all or nothing.
 */
export default function BankImport({
  subjects,
  target,
  onClose,
  onDone,
}: {
  subjects: BankSubject[];
  target: ImportTarget;
  onClose: () => void;
  onDone: (message: string, firstChapterId: number | null) => void;
}) {
  const [subjectChoice, setSubjectChoice] = useState<string>(
    subjects[0] ? String(subjects[0].id) : NEW_SUBJECT,
  );
  const [newSubjectName, setNewSubjectName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ParsedBankRow[]>([]);
  const [errors, setErrors] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const fixedChapter = target.kind === 'chapter' ? target.chapter.name : undefined;
  const groups = groupByChapter(rows);

  const heading =
    target.kind === 'chapter'
      ? `Upload into ${target.subject.name} › ${target.chapter.name}`
      : target.kind === 'subject'
        ? `Upload into ${target.subject.name}`
        : 'Upload questions';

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

  async function accept(chosen: File | undefined) {
    if (!chosen) return;
    setFailure(null);
    setFile(chosen);
    if (!/\.csv$/i.test(chosen.name)) {
      setRows([]);
      setErrors([
        `“${chosen.name}” is not a CSV. In Excel or Google Sheets choose Save As / Download → CSV.`,
      ]);
      return;
    }
    const parsed = parseBankCsv(await chosen.text(), fixedChapter);
    setRows(parsed.rows);
    setErrors(parsed.errors);
  }

  async function runImport() {
    if (!file) return;
    setFailure(null);
    setBusy(true);
    try {
      let result;
      let subjectName: string;
      if (target.kind === 'chapter') {
        result = await importChapterCsv(target.chapter.id, file);
        subjectName = target.subject.name;
      } else {
        let subject: BankSubject | undefined;
        if (target.kind === 'subject') subject = target.subject;
        else if (subjectChoice === NEW_SUBJECT) {
          const name = newSubjectName.trim();
          if (!name) throw new Error('Name the new subject.');
          subject = { ...(await createSubject(name)), chapters: [] };
        } else subject = subjects.find((s) => String(s.id) === subjectChoice);
        if (!subject) throw new Error('Pick a subject.');
        result = await importBankCsv(subject.id, file);
        subjectName = subject.name;
      }

      const chapterCount = Object.keys(result.by_chapter).length;
      const firstName = (fixedChapter ?? groups[0]?.name ?? '').toLowerCase();
      const firstChapter =
        result.subject.chapters.find((c) => c.name.toLowerCase() === firstName) ??
        result.subject.chapters[0];
      onDone(
        `Imported ${result.created} question${result.created === 1 ? '' : 's'} into ${chapterCount} chapter${
          chapterCount === 1 ? '' : 's'
        } of ${subjectName}.`,
        firstChapter?.id ?? null,
      );
    } catch (error) {
      const serverErrors = (error as { response?: { data?: { errors?: unknown } } })?.response?.data
        ?.errors;
      if (Array.isArray(serverErrors) && serverErrors.length > 0) {
        setErrors(serverErrors.map(String));
      } else {
        setFailure(
          error instanceof Error && !('isAxiosError' in error)
            ? error.message
            : errorMessage(error, 'Import failed. Nothing was imported.'),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title={heading}
      action={
        <button type="button" className="ex-btn-ghost ex-btn-sm" onClick={onClose} disabled={busy}>
          Close
        </button>
      }
    >
      {target.kind === 'any' && (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="text-[14px]">
            <span className="mb-1 block font-semibold">Subject</span>
            <select
              className="ex-select"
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
        </div>
      )}

      <button
        type="button"
        disabled={busy}
        onClick={() => fileInput.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void accept(event.dataTransfer.files?.[0]);
        }}
        className={`flex w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors ${
          dragging ? 'border-accent bg-accent/5' : 'border-line bg-page hover:border-accent'
        }`}
      >
        <span className="font-serif text-[18px]">
          {file ? file.name : 'Drop a CSV here, or click to choose'}
        </span>
        <span className="text-[13px] text-muted">
          {fixedChapter
            ? `Every row goes into “${fixedChapter}” — the chapter column is optional.`
            : 'Each row’s chapter column decides its chapter; new chapters are created.'}
        </span>
      </button>
      <input
        ref={fileInput}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(event) => {
          const chosen = event.target.files?.[0];
          event.target.value = '';
          void accept(chosen);
        }}
      />

      <details className="mt-3 text-[13px] text-muted">
        <summary className="cursor-pointer">CSV format</summary>
        <p className="mt-2">
          Columns: <span className="ex-code">chapter</span>, type (mc_one, mc_many, true_false,
          fill_blank, essay), question, option_1…option_6, correct (option numbers like{' '}
          <span className="ex-code">1;3</span>, True/False, or answers like{' '}
          <span className="ex-code">newton|N</span>), points, explanation.{' '}
          <button type="button" className="ex-btn-ghost ex-btn-sm" onClick={downloadTemplate}>
            Download template
          </button>
        </p>
      </details>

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
        <div className="mt-5">
          <p className="font-semibold">
            {rows.length} question{rows.length === 1 ? '' : 's'} in {groups.length} chapter
            {groups.length === 1 ? '' : 's'}
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {groups.map((group) => (
              <div key={group.name} className="rounded-md border border-line bg-white p-3">
                <div className="flex items-center justify-between">
                  <strong className="truncate">{group.name}</strong>
                  <span className="ex-chip">{group.rows.length}</span>
                </div>
                <ul className="mt-1 space-y-0.5 text-[13px]">
                  {group.rows.slice(0, 3).map((row) => (
                    <li key={row.line} className="truncate text-muted">
                      <span className="text-ink">{row.payload.prompt}</span> ·{' '}
                      {QUESTION_TYPE_LABELS[row.payload.type!]}
                    </li>
                  ))}
                  {group.rows.length > 3 && (
                    <li className="text-muted">…and {group.rows.length - 3} more</li>
                  )}
                </ul>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              className="ex-btn-primary"
              disabled={busy}
              onClick={() => void runImport()}
            >
              {busy ? 'Importing…' : `Import ${rows.length} question${rows.length === 1 ? '' : 's'}`}
            </button>
          </div>
        </div>
      )}
    </Panel>
  );
}
