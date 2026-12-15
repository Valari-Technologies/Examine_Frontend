import { useEffect, useState } from 'react';
import { errorMessage } from '../../api/client';
import { addFromBank, listBankQuestions, listSubjects } from '../../api/tests';
import { Alert, Spinner } from '../../components/ui';
import { QUESTION_TYPE_LABELS, type BankQuestion, type BankSubject, type Question } from '../../types';

/**
 * Pull questions from the examiner's bank onto this exam: subjects on the
 * left, that subject's chapters on the right. Tick a chapter to take all of
 * it, or open it and tick single questions.
 */
export default function BankPicker({
  publicId,
  token,
  existing,
  onAdded,
  onClose,
  onOpenBank,
  reloadKey = 0,
}: {
  publicId: string;
  token: string;
  existing: Question[];
  onAdded: (questions: Question[], message: string) => void;
  onClose: () => void;
  onOpenBank?: () => void;
  reloadKey?: number;
}) {
  const [subjects, setSubjects] = useState<BankSubject[] | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<number, BankQuestion[] | 'loading'>>({});
  const [wholeChapters, setWholeChapters] = useState<Set<number>>(new Set());
  const [picked, setPicked] = useState<Map<number, number>>(new Map()); // question → chapter
  const [busy, setBusy] = useState(false);

  const onExam = new Set(existing.map((q) => q.source).filter((id): id is number => !!id));

  useEffect(() => {
    listSubjects()
      .then((list) => {
        setSubjects(list);
        setActiveId((current) =>
          current !== null && list.some((s) => s.id === current) ? current : list[0]?.id ?? null,
        );
        setOpen({});
      })
      .catch((error) => setFailure(errorMessage(error, 'Could not load your question bank.')));
  }, [reloadKey]);

  async function toggleOpen(chapterId: number) {
    if (open[chapterId]) {
      const next = { ...open };
      delete next[chapterId];
      setOpen(next);
      return;
    }
    setOpen({ ...open, [chapterId]: 'loading' });
    try {
      const questions = await listBankQuestions(chapterId);
      setOpen((current) => ({ ...current, [chapterId]: questions }));
    } catch (error) {
      setFailure(errorMessage(error, 'Could not load that chapter.'));
    }
  }

  function toggleChapter(id: number) {
    const next = new Set(wholeChapters);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setWholeChapters(next);
  }

  function toggleQuestion(id: number, chapterId: number) {
    const next = new Map(picked);
    if (next.has(id)) next.delete(id);
    else next.set(id, chapterId);
    setPicked(next);
  }

  async function submit() {
    setBusy(true);
    setFailure(null);
    try {
      const result = await addFromBank(publicId, token, {
        // A single question inside a chapter already taken whole is redundant.
        question_ids: [...picked].filter(([, ch]) => !wholeChapters.has(ch)).map(([id]) => id),
        chapter_ids: [...wholeChapters],
      });
      const skipped = result.skipped ? ` ${result.skipped} already on the exam.` : '';
      onAdded(
        result.questions,
        `Added ${result.added} question${result.added === 1 ? '' : 's'}.${skipped}`,
      );
    } catch (error) {
      setFailure(errorMessage(error, 'Could not add those questions.'));
    } finally {
      setBusy(false);
    }
  }

  /** How many questions a subject currently contributes, for the left badges. */
  function selectedIn(subject: BankSubject) {
    let n = 0;
    for (const chapter of subject.chapters) {
      if (wholeChapters.has(chapter.id)) n += chapter.question_count;
      else for (const [, ch] of picked) if (ch === chapter.id) n += 1;
    }
    return n;
  }

  const total = (subjects ?? []).reduce((sum, s) => sum + selectedIn(s), 0);
  const active = subjects?.find((s) => s.id === activeId) ?? null;

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-pop">
      {/* Header */}
      <div className="flex items-center gap-3 border-b border-line bg-gradient-to-r from-brand to-brand-dark px-6 py-4 text-white">
        <div className="mr-auto">
          <h2 className="font-serif text-[22px] leading-tight !text-white">Question bank</h2>
          <p className="text-[13px] text-white/70">Choose what to add to this exam</p>
        </div>
        {onOpenBank && (
          <button
            type="button"
            className="rounded-md border border-white/30 px-3 py-1.5 text-[13px] font-medium text-white transition hover:bg-white/10"
            onClick={onOpenBank}
          >
            ✎ Manage bank
          </button>
        )}
        <button
          type="button"
          aria-label="Close"
          className="grid h-8 w-8 place-items-center rounded-md text-[18px] text-white/80 transition hover:bg-white/10 hover:text-white"
          onClick={onClose}
        >
          ✕
        </button>
      </div>

      {failure && (
        <div className="px-6 pt-4">
          <Alert kind="error">{failure}</Alert>
        </div>
      )}

      {subjects === null ? (
        <div className="p-10">
          <Spinner label="Loading…" />
        </div>
      ) : subjects.length === 0 ? (
        <div className="flex flex-col items-center gap-4 px-6 py-16 text-center">
          <div className="grid h-14 w-14 place-items-center rounded-full bg-brand-tint text-[26px]">
            📚
          </div>
          <p className="font-serif text-[20px]">Your bank is empty</p>
          {onOpenBank && (
            <button type="button" className="ex-btn-primary ex-btn-lg" onClick={onOpenBank}>
              + Add questions to the bank
            </button>
          )}
        </div>
      ) : (
        <div className="grid min-h-[420px] md:h-[72vh] md:grid-cols-[260px_1fr]">
          {/* Subjects */}
          <nav className="flex gap-1 overflow-x-auto border-b border-line bg-soft p-3 md:flex-col md:overflow-y-auto md:border-b-0 md:border-r">
            {subjects.map((subject) => {
              const n = selectedIn(subject);
              const isActive = subject.id === activeId;
              return (
                <button
                  key={subject.id}
                  type="button"
                  onClick={() => setActiveId(subject.id)}
                  className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] transition ${
                    isActive
                      ? 'bg-white font-semibold text-ink shadow-card ring-1 ring-line'
                      : 'text-muted hover:bg-white/70 hover:text-ink'
                  }`}
                >
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-md text-[13px] font-bold uppercase ${
                      isActive ? 'bg-brand text-white' : 'bg-line/60 text-muted'
                    }`}
                  >
                    {subject.name.charAt(0)}
                  </span>
                  <span className="min-w-0 flex-1 truncate capitalize">{subject.name}</span>
                  {n > 0 && (
                    <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">
                      {n}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Chapters */}
          <div className="overflow-y-auto p-4 sm:p-5">
            {active && (
              <>
                <div className="mb-3 flex items-baseline justify-between">
                  <h3 className="font-serif text-[19px] capitalize">{active.name}</h3>
                  <span className="text-[13px] text-muted">
                    {active.chapters.length} chapter{active.chapters.length === 1 ? '' : 's'}
                  </span>
                </div>
                {active.chapters.length === 0 && (
                  <p className="rounded-lg border border-dashed border-line p-6 text-center text-muted">
                    No chapters yet
                  </p>
                )}
                <ul className="grid items-start gap-3 lg:grid-cols-2">
                  {active.chapters.map((chapter) => {
                    const whole = wholeChapters.has(chapter.id);
                    const loaded = open[chapter.id];
                    const empty = chapter.question_count === 0;
                    return (
                      <li
                        key={chapter.id}
                        className={`overflow-hidden rounded-lg border transition ${
                          whole
                            ? 'border-brand bg-brand-tint/40 shadow-card'
                            : 'border-line bg-white hover:border-brand/40'
                        }`}
                      >
                        <div className="flex items-center gap-3 px-4 py-4">
                          <input
                            type="checkbox"
                            className="ex-checkbox h-6 w-6 shrink-0 cursor-pointer"
                            checked={whole}
                            disabled={empty}
                            onChange={() => toggleChapter(chapter.id)}
                            aria-label={`Add all of ${chapter.name}`}
                          />
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 items-center gap-2 text-left [&>span:first-child]:text-[16px]"
                            onClick={() => void toggleOpen(chapter.id)}
                            aria-expanded={!!loaded}
                            disabled={empty}
                          >
                            <span className="min-w-0 flex-1 truncate text-[15px] font-medium text-ink">
                              {chapter.name}
                            </span>
                            <span className="shrink-0 rounded-full bg-soft px-2.5 py-0.5 text-[12px] font-semibold text-muted ring-1 ring-line">
                              {chapter.question_count}
                            </span>
                            {!empty && (
                              <span
                                className={`shrink-0 text-muted transition-transform ${
                                  loaded ? 'rotate-90' : ''
                                }`}
                                aria-hidden="true"
                              >
                                ›
                              </span>
                            )}
                          </button>
                        </div>

                        {loaded === 'loading' && (
                          <div className="border-t border-line px-4 py-3">
                            <Spinner label="Loading…" />
                          </div>
                        )}
                        {Array.isArray(loaded) && (
                          <ul className="divide-y divide-line border-t border-line bg-page/60">
                            {loaded.map((question) => {
                              const already = onExam.has(question.id);
                              const checked = whole || already || picked.has(question.id);
                              return (
                                <li key={question.id}>
                                  <label
                                    className={`flex items-start gap-3 px-4 py-2.5 pl-11 text-[14px] ${
                                      already || whole ? 'opacity-60' : 'cursor-pointer hover:bg-white'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      className="ex-checkbox mt-0.5 shrink-0"
                                      checked={checked}
                                      disabled={whole || already}
                                      onChange={() => toggleQuestion(question.id, chapter.id)}
                                    />
                                    <span className="min-w-0 flex-1">{question.prompt}</span>
                                    <span className="shrink-0 text-[11px] uppercase tracking-wide text-faint">
                                      {already ? 'Added' : QUESTION_TYPE_LABELS[question.type]}
                                    </span>
                                  </label>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        </div>
      )}

      {/* Footer */}
      {subjects && subjects.length > 0 && (
        <div className="flex items-center gap-3 border-t border-line bg-soft px-6 py-3.5">
          <span className="mr-auto text-[14px]">
            {total > 0 ? (
              <>
                <strong className="text-[17px] text-ink">{total}</strong>{' '}
                <span className="text-muted">selected</span>
              </>
            ) : (
              <span className="text-muted">Nothing selected</span>
            )}
          </span>
          {total > 0 && (
            <button
              type="button"
              className="ex-btn-ghost"
              onClick={() => {
                setPicked(new Map());
                setWholeChapters(new Set());
              }}
            >
              Clear
            </button>
          )}
          <button
            type="button"
            className="ex-btn-primary ex-btn-lg"
            disabled={busy || total === 0}
            onClick={() => void submit()}
          >
            {busy ? 'Adding…' : total > 0 ? `Add ${total} to exam` : 'Add to exam'}
          </button>
        </div>
      )}
    </div>
  );
}
