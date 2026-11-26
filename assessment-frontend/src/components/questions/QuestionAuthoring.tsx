import { useId } from 'react';
import { Pin, PinOff, Plus, X } from 'lucide-react';

import { Label } from '@/components/ui/Label';
import { CustomSelect } from '@/components/ui/CustomSelect';
import { cn } from '@/lib/utils';
import {
  MANUALLY_GRADED_TYPES,
  QUESTION_TYPE_LABELS,
  type AnswerMatchMode,
  type OptionRole,
  type QuestionAnswerKey,
  type QuestionType,
} from '@/types/question';

import { blankOption, type OptionDraft } from './authoring';


/**
 * Authoring widgets for a typed question: the type picker, the option-row
 * editor and the answer-key editor.
 *
 * Kept out of QuestionForm because what a question needs filling in depends
 * entirely on its type — a matching question needs two linked columns, a
 * numeric one needs a value and a tolerance, an essay needs neither — and
 * folding all ten shapes into the form itself buries the fields that are
 * common to every question.
 */

// ---------------------------------------------------------------------------
// Type picker
// ---------------------------------------------------------------------------

const TYPE_ORDER: QuestionType[] = [
  'mcq_single',
  'mcq_multi',
  'true_false',
  'fill_blank',
  'numeric',
  'matching',
  'ordering',
  'short_answer',
  'essay',
];

export function QuestionTypePicker({
  value,
  onChange,
}: {
  value: QuestionType;
  onChange: (type: QuestionType) => void;
}) {
  return (
    <div className="space-y-2">
      <Label className="text-xs font-black text-slate-550 uppercase tracking-wider">
        Question Type
      </Label>
      <CustomSelect
        options={TYPE_ORDER.map((type) => ({
          value: type,
          label: QUESTION_TYPE_LABELS[type],
        }))}
        value={value}
        onChange={(next) => onChange(next as QuestionType)}
        containerClassName="w-full"
      />
      {MANUALLY_GRADED_TYPES.includes(value) && (
        <p className="text-[11px] font-medium text-sky-700">
          Answers to this type are marked by a teacher, so results wait for
          grading before they can be published.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Options editor
// ---------------------------------------------------------------------------

const inputClasses =
  'w-full py-2 px-3 rounded-lg border border-slate-200 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:border-indigo-500 transition-all';

export interface OptionsEditorProps {
  type: QuestionType;
  options: OptionDraft[];
  onChange: (options: OptionDraft[]) => void;
}

export function OptionsEditor({ type, options, onChange }: OptionsEditorProps) {
  const groupName = useId();

  const update = (index: number, patch: Partial<OptionDraft>) =>
    onChange(options.map((o, i) => (i === index ? { ...o, ...patch } : o)));

  const remove = (index: number) => onChange(options.filter((_, i) => i !== index));

  const add = (role: OptionRole) => onChange([...options, blankOption(role)]);

  const indicesOf = (role: OptionRole) =>
    options.map((o, i) => ({ option: o, index: i })).filter((e) => e.option.role === role);

  if (type === 'mcq_single' || type === 'mcq_multi' || type === 'true_false') {
    const multiple = type === 'mcq_multi';
    const rows = indicesOf('choice');

    return (
      <fieldset className="space-y-3">
        <legend className="mb-2 text-xs font-black uppercase tracking-wider text-slate-550">
          {multiple ? 'Choices (tick every correct one)' : 'Choices (select the correct one)'}
        </legend>
        {rows.map(({ option, index }, position) => (
          <div
            key={option.id ?? `new-${index}`}
            className="flex items-start gap-3 rounded-xl border border-slate-200/50 bg-slate-50/30 p-3 transition-colors hover:bg-slate-50"
          >
            <div className="pt-2">
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={multiple ? undefined : groupName}
                checked={option.is_correct}
                aria-label={`Mark choice ${position + 1} correct`}
                onChange={(e) => {
                  if (multiple) {
                    update(index, { is_correct: e.target.checked });
                  } else {
                    // Exactly one key for a choose-one, so selecting a row
                    // clears every other row.
                    onChange(
                      options.map((o, i) =>
                        o.role === 'choice' ? { ...o, is_correct: i === index } : o,
                      ),
                    );
                  }
                }}
                className="h-4.5 w-4.5 cursor-pointer accent-indigo-600"
              />
            </div>
            <div className="flex-1 space-y-1.5">
              <Label className="cursor-pointer text-xs font-bold text-slate-700">
                Choice {String.fromCharCode(65 + position)}
              </Label>
              <input
                type="text"
                value={option.text}
                placeholder={`Enter choice ${String.fromCharCode(65 + position)}`}
                onChange={(e) => update(index, { text: e.target.value })}
                className={inputClasses}
              />
            </div>
            <div className="flex shrink-0 items-center gap-1 pt-6">
              <button
                type="button"
                title={
                  option.is_pinned
                    ? 'Pinned — stays in place when choices are shuffled'
                    : 'Pin so shuffling leaves this choice in place'
                }
                onClick={() => update(index, { is_pinned: !option.is_pinned })}
                className={cn(
                  'rounded-md border p-1.5',
                  option.is_pinned
                    ? 'border-indigo-300 bg-indigo-50 text-indigo-600'
                    : 'border-slate-200 text-slate-400',
                )}
              >
                {option.is_pinned ? <Pin className="h-3.5 w-3.5" /> : <PinOff className="h-3.5 w-3.5" />}
              </button>
              {rows.length > 2 && (
                <button
                  type="button"
                  title="Remove this choice"
                  onClick={() => remove(index)}
                  className="rounded-md border border-slate-200 p-1.5 text-slate-400 hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
        {type !== 'true_false' && (
          <AddRowButton label="Add choice" onClick={() => add('choice')} />
        )}
      </fieldset>
    );
  }

  if (type === 'matching') {
    const prompts = indicesOf('prompt');
    const matches = indicesOf('match');

    return (
      <div className="space-y-5">
        <fieldset className="space-y-3">
          <legend className="mb-2 text-xs font-black uppercase tracking-wider text-slate-550">
            Answers to choose from
          </legend>
          {matches.map(({ option, index }, position) => (
            <div key={option.id ?? `m-${index}`} className="flex items-center gap-2">
              <span className="w-6 text-xs font-bold text-slate-400">{position + 1}.</span>
              <input
                type="text"
                value={option.text}
                placeholder="Answer text"
                onChange={(e) => update(index, { text: e.target.value })}
                className={inputClasses}
              />
              {matches.length > 1 && (
                <button
                  type="button"
                  title="Remove this answer"
                  onClick={() => remove(index)}
                  className="shrink-0 rounded-md border border-slate-200 p-1.5 text-slate-400 hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          <AddRowButton label="Add answer" onClick={() => add('match')} />
        </fieldset>

        <fieldset className="space-y-3">
          <legend className="mb-2 text-xs font-black uppercase tracking-wider text-slate-550">
            Items, and which answer each one pairs with
          </legend>
          {prompts.map(({ option, index }, position) => (
            <div
              key={option.id ?? `p-${index}`}
              className="flex flex-col gap-2 rounded-xl border border-slate-200/50 bg-slate-50/30 p-3 sm:flex-row sm:items-center"
            >
              <span className="w-6 text-xs font-bold text-slate-400">{position + 1}.</span>
              <input
                type="text"
                value={option.text}
                placeholder="Item text"
                onChange={(e) => update(index, { text: e.target.value })}
                className={inputClasses}
              />
              <CustomSelect
                options={[
                  { value: '', label: 'pairs with…' },
                  ...matches
                    .filter((m) => m.option.text.trim())
                    .map((m, i) => ({
                      value: m.option.match_key,
                      label: `${i + 1}. ${m.option.text}`,
                    })),
                ]}
                value={option.match_key}
                onChange={(val) => update(index, { match_key: val })}
                containerClassName="w-full sm:w-56"
              />
              {prompts.length > 1 && (
                <button
                  type="button"
                  title="Remove this item"
                  onClick={() => remove(index)}
                  className="shrink-0 rounded-md border border-slate-200 p-1.5 text-slate-400 hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          <AddRowButton label="Add item" onClick={() => add('prompt')} />
          <p className="text-[11px] font-medium text-slate-400">
            Two items may share one answer. The answer column is always shuffled
            when the question is delivered.
          </p>
        </fieldset>
      </div>
    );
  }

  if (type === 'ordering') {
    const rows = indicesOf('sequence');
    return (
      <fieldset className="space-y-3">
        <legend className="mb-2 text-xs font-black uppercase tracking-wider text-slate-550">
          Items, in their correct order
        </legend>
        {rows.map(({ option, index }, position) => (
          <div key={option.id ?? `s-${index}`} className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-500">
              {position + 1}
            </span>
            <input
              type="text"
              value={option.text}
              placeholder={`Item ${position + 1}`}
              onChange={(e) => update(index, { text: e.target.value })}
              className={inputClasses}
            />
            {rows.length > 2 && (
              <button
                type="button"
                title="Remove this item"
                onClick={() => remove(index)}
                className="shrink-0 rounded-md border border-slate-200 p-1.5 text-slate-400 hover:text-destructive"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
        <AddRowButton label="Add item" onClick={() => add('sequence')} />
        <p className="text-[11px] font-medium text-slate-400">
          Students always see these shuffled; this order is the answer key.
        </p>
      </fieldset>
    );
  }

  return null;
}

function AddRowButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-2 text-xs font-bold text-slate-500 hover:border-indigo-400 hover:text-indigo-600"
    >
      <Plus className="h-3.5 w-3.5" /> {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Answer key editor
// ---------------------------------------------------------------------------

export function AnswerKeyEditor({
  type,
  value,
  onChange,
}: {
  type: QuestionType;
  value: QuestionAnswerKey;
  onChange: (next: QuestionAnswerKey) => void;
}) {
  const patch = (next: Partial<QuestionAnswerKey>) => onChange({ ...value, ...next });

  if (type === 'fill_blank') {
    return (
      <fieldset className="space-y-3">
        <legend className="mb-2 text-xs font-black uppercase tracking-wider text-slate-550">
          Accepted answers
        </legend>
        {(value.accepted_values.length ? value.accepted_values : ['']).map((accepted, index) => (
          <div key={index} className="flex items-center gap-2">
            <input
              type="text"
              value={accepted}
              placeholder="An answer that scores full marks"
              onChange={(e) => {
                const next = [...(value.accepted_values.length ? value.accepted_values : [''])];
                next[index] = e.target.value;
                patch({ accepted_values: next });
              }}
              className={inputClasses}
            />
            {value.accepted_values.length > 1 && (
              <button
                type="button"
                title="Remove"
                onClick={() =>
                  patch({ accepted_values: value.accepted_values.filter((_, i) => i !== index) })
                }
                className="shrink-0 rounded-md border border-slate-200 p-1.5 text-slate-400 hover:text-destructive"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        ))}
        <AddRowButton
          label="Add accepted answer"
          onClick={() =>
            patch({ accepted_values: [...(value.accepted_values.length ? value.accepted_values : ['']), ''] })
          }
        />

        <div className="grid grid-cols-1 gap-4 pt-2 md:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-xs font-black uppercase tracking-wider text-slate-550">
              Matching
            </Label>
            <CustomSelect
              options={[
                { value: 'exact', label: 'Exact match' },
                { value: 'contains', label: 'Answer contains this' },
                { value: 'regex', label: 'Regular expression' },
              ]}
              value={value.match_mode}
              onChange={(val) => patch({ match_mode: val as AnswerMatchMode })}
              containerClassName="w-full"
            />
          </div>
          <label className="flex items-center gap-2 self-end rounded-xl border border-slate-200/40 bg-slate-50/50 p-3">
            <input
              type="checkbox"
              checked={value.case_sensitive}
              onChange={(e) => patch({ case_sensitive: e.target.checked })}
              className="h-4.5 w-4.5 cursor-pointer accent-indigo-600"
            />
            <span className="select-none text-sm font-bold text-slate-700">
              Case sensitive
            </span>
          </label>
        </div>
      </fieldset>
    );
  }

  if (type === 'numeric') {
    return (
      <fieldset className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <legend className="mb-2 text-xs font-black uppercase tracking-wider text-slate-550">
          Correct value
        </legend>
        <div className="space-y-2">
          <Label className="text-xs font-bold text-slate-700">Value</Label>
          <input
            type="text"
            inputMode="decimal"
            value={value.numeric_value ?? ''}
            placeholder="e.g. 3.14"
            onChange={(e) => patch({ numeric_value: e.target.value || null })}
            className={inputClasses}
          />
        </div>
        <div className="space-y-2">
          <Label className="text-xs font-bold text-slate-700">Tolerance (±)</Label>
          <input
            type="text"
            inputMode="decimal"
            value={value.numeric_tolerance}
            placeholder="0"
            onChange={(e) => patch({ numeric_tolerance: e.target.value })}
            className={inputClasses}
          />
          <p className="text-[11px] font-medium text-slate-400">
            Anything within this distance of the value scores full marks.
          </p>
        </div>
      </fieldset>
    );
  }

  if (MANUALLY_GRADED_TYPES.includes(type)) {
    return (
      <div className="space-y-2">
        <Label className="text-xs font-black uppercase tracking-wider text-slate-550">
          Rubric (optional)
        </Label>
        <textarea
          rows={3}
          value={value.rubric}
          placeholder="What you are looking for when marking this answer"
          onChange={(e) => patch({ rubric: e.target.value })}
          className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 transition-all focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
        />
        <p className="text-[11px] font-medium text-slate-400">
          Shown to whoever grades the answer, never to the student.
        </p>
      </div>
    );
  }

  return null;
}
