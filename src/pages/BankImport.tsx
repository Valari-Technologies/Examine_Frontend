import { useRef, useState } from 'react';
import { errorMessage } from '../api/client';
import { createSubject, importBankCsv, importChapterCsv } from '../api/tests';
import { Alert } from '../components/ui';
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
      ? `Upload to ${target.subject.name} › ${target.chapter.name}`
      : target.kind === 'subject'
        ? `Upload to ${target.subject.name}`
        : 'Upload file';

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

  const ready = errors.length === 0 && groups.length > 0;
  const step = (n: number, title: string, done: boolean) => (
    <div className="mb-3 flex items-center gap-3">
      <span
        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[14px] font-bold ${
          done ? 'bg-green text-white' : 'bg-brand text-white'
        }`}
      >
        {done ? '✓' : n}
      </span>
      <h3 className="text-[17px] font-semibold text-ink">{title}</h3>
    </div>
  );

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-pop">
      <div className="flex items-center gap-3 bg-gradient-to-r from-brand to-brand-dark px-6 py-4 text-white">
        <div className="mr-auto">
          <h2 className="font-serif text-[22px] leading-tight !text-white">{heading}</h2>
          <p className="text-[13px] text-white/70">Add many questions at once from a spreadsheet</p>
        </div>
        <button
          type="button"
          className="rounded-md border border-white/30 px-3 py-1.5 text-[13px] font-medium text-white transition hover:bg-white/10"
          onClick={downloadTemplate}
        >
          ⬇ Sample file
        </button>
        <button
          type="button"
          aria-label="Close"
          disabled={busy}
          className="grid h-8 w-8 place-items-center rounded-md text-[18px] text-white/80 transition hover:bg-white/10 hover:text-white"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      <div className="max-h-[70vh] space-y-8 overflow-y-auto p-6">
        {target.kind === 'any' && (
          <section>
            {step(1, 'Choose a subject', subjectChoice !== NEW_SUBJECT || !!newSubjectName.trim())}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {subjects.map((s) => {
                const on = subjectChoice === String(s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={busy}
                    onClick={() => setSubjectChoice(String(s.id))}
                    className={`flex items-center gap-3 rounded-lg border-2 p-4 text-left transition ${
                      on ? 'border-brand bg-brand-tint/50 shadow-card' : 'border-line hover:border-brand/40'
                    }`}
                  >
                    <span
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[16px] font-bold uppercase ${
                        on ? 'bg-brand text-white' : 'bg-soft text-muted'
                      }`}
                    >
                      {s.name.charAt(0)}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-[16px] font-semibold capitalize text-ink">
                        {s.name}
                      </span>
                      <span className="block text-[13px] text-muted">
                        {s.chapters.length} chapter{s.chapters.length === 1 ? '' : 's'}
                      </span>
                    </span>
                  </button>
                );
              })}
              <div
                className={`flex flex-col justify-center gap-2 rounded-lg border-2 border-dashed p-4 transition ${
                  subjectChoice === NEW_SUBJECT ? 'border-brand bg-brand-tint/50' : 'border-line'
                }`}
                onClick={() => setSubjectChoice(NEW_SUBJECT)}
              >
                <span className="text-[16px] font-semibold text-ink">+ New subject</span>
                {subjectChoice === NEW_SUBJECT && (
                  <input
                    className="ex-input"
                    placeholder="Subject name"
                    value={newSubjectName}
                    maxLength={255}
                    disabled={busy}
                    autoFocus
                    onChange={(event) => setNewSubjectName(event.target.value)}
                    aria-label="New subject name"
                  />
                )}
              </div>
            </div>
          </section>
        )}

        <section>
          {step(target.kind === 'any' ? 2 : 1, 'Choose your file', !!file && errors.length === 0)}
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
            className={`flex w-full flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${
              dragging
                ? 'scale-[1.01] border-accent bg-accent-tint/40'
                : file
                  ? 'border-green/60 bg-green/5'
                  : 'border-line bg-page hover:border-brand/50 hover:bg-brand-tint/20'
            }`}
          >
            <span className="grid h-16 w-16 place-items-center rounded-full bg-white text-[30px] shadow-card">
              {file ? '📄' : '⬆'}
            </span>
            <span className="font-serif text-[21px] text-ink">
              {file ? file.name : 'Drag your file here'}
            </span>
            <span className="ex-btn-default pointer-events-none">
              {file ? 'Choose a different file' : 'Browse files'}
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

          {errors.length > 0 && (
            <Alert kind="error" className="mt-4">
              <p className="font-semibold">Please fix these lines in your file and upload it again.</p>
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
        </section>

        {ready && (
          <section>
            {step(target.kind === 'any' ? 3 : 2, 'Check and add', false)}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {groups.map((group) => (
                <div key={group.name} className="rounded-lg border border-line bg-white p-4 shadow-card">
                  <div className="flex items-start justify-between gap-2">
                    <strong className="text-[15px] leading-snug">{group.name}</strong>
                    <span className="shrink-0 rounded-full bg-brand px-2.5 py-0.5 text-[12px] font-bold text-white">
                      {group.rows.length}
                    </span>
                  </div>
                  <ul className="mt-2 space-y-1 text-[13px]">
                    {group.rows.slice(0, 3).map((row) => (
                      <li key={row.line} className="truncate text-muted">
                        • {row.payload.prompt}
                      </li>
                    ))}
                    {group.rows.length > 3 && (
                      <li className="text-faint">+{group.rows.length - 3} more</li>
                    )}
                  </ul>
                  <p className="mt-2 text-[11px] uppercase tracking-wide text-faint">
                    {[...new Set(group.rows.map((r) => QUESTION_TYPE_LABELS[r.payload.type!]))].join(' · ')}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-line bg-soft px-6 py-4">
        <span className="mr-auto text-[14px] text-muted">
          {ready ? (
            <>
              <strong className="text-[17px] text-ink">{rows.length}</strong> questions in{' '}
              <strong className="text-ink">{groups.length}</strong> chapters
            </>
          ) : (
            'No file chosen yet'
          )}
        </span>
        <button type="button" className="ex-btn-ghost" onClick={onClose} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="ex-btn-primary ex-btn-lg"
          disabled={busy || !ready}
          onClick={() => void runImport()}
        >
          {busy ? 'Adding…' : ready ? `Add ${rows.length} questions` : 'Add questions'}
        </button>
      </div>
    </div>
  );
}
