import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AxiosError } from 'axios';
import { AlertTriangle, CheckCircle2, ClipboardCheck, Send } from 'lucide-react';

import { QuestionRenderer } from '@/components/questions/QuestionRenderer';
import {
  GRADE_STATE_CLASSES,
  GRADE_STATE_LABELS,
  responseToText,
} from '@/components/questions/responses';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { examsService, type EvaluateMarkItem } from '@/services/exams.service';
import { resultsService } from '@/services/results.service';
import { cn } from '@/lib/utils';
import type { ReviewQuestion } from '@/types';

export default function EvaluateExamPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const queryClient = useQueryClient();
  const sId = Number(sessionId);

  const [error, setError] = useState<string | null>(null);
  // Shows a confirmation after an evaluate succeeds. Without it, a re-save (which doesn't
  // change the visible status) looked like it did nothing — the reported bug.
  const [savedAt, setSavedAt] = useState<number | null>(null);
  /**
   * Marks the teacher has typed but not yet saved, keyed by question id.
   * Kept separate from the fetched review so an in-progress edit is not wiped
   * by a background refetch.
   */
  const [marks, setMarks] = useState<Record<number, string>>({});

  const { data: review, isLoading } = useQuery({
    queryKey: ['session-review', sessionId],
    queryFn: () => examsService.review(sId),
    enabled: !!sessionId,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['session-review', sessionId] });
    queryClient.invalidateQueries({ queryKey: ['exam-sessions'] });
    queryClient.invalidateQueries({ queryKey: ['class-results'] });
  };

  const reportError = (err: unknown, fallback: string) => {
    if (err instanceof AxiosError && err.response?.data) {
      const data = err.response.data as Record<string, string[] | string>;
      const first = data.detail ?? Object.values(data)[0];
      setError(Array.isArray(first) ? first[0] : String(first));
    } else {
      setError(fallback);
    }
  };

  /** Only questions whose marks actually changed are sent. */
  const pendingOverrides = useMemo<EvaluateMarkItem[]>(() => {
    if (!review) return [];
    return review.questions
      .filter((q) => {
        const typed = marks[q.question_id];
        return typed !== undefined && typed !== '' && typed !== q.marks_obtained;
      })
      .map((q) => ({
        question_id: q.question_id,
        marks_awarded: marks[q.question_id],
      }));
  }, [review, marks]);

  const evaluateMutation = useMutation({
    // Auto-scored questions already have their marks; this sends whatever the
    // teacher adjusted (an essay's marks, or an override on a graded answer)
    // and moves submitted -> evaluated, which is what makes the result
    // publishable.
    mutationFn: () => examsService.evaluate(sId, pendingOverrides),
    onSuccess: () => {
      setError(null);
      setSavedAt(Date.now());
      setMarks({});
      invalidate();
    },
    onError: (err) => reportError(err, 'Failed to save evaluation.'),
  });

  const publishMutation = useMutation({
    mutationFn: () => resultsService.publish(review!.result.id, true),
    onSuccess: () => { setError(null); invalidate(); },
    onError: (err) => reportError(err, 'Failed to publish result.'),
  });

  if (isLoading) return <Spinner label="Loading exam review..." />;
  if (!review) return <p className="text-sm text-destructive">Exam review not found.</p>;

  const isPublished = review.status === 'published';
  const isEvaluated = review.status === 'evaluated';

  const obtainedTotal = parseFloat(review.result.obtained_marks) || 0;
  const maxTotal = parseFloat(review.result.total_marks);
  const obtainedPct = maxTotal > 0 ? (obtainedTotal / maxTotal) * 100 : 0;

  // Answers still needing a human. While any remain the score on screen is
  // provisional and the server refuses to publish it.
  const stillPending = review.questions.filter((q) => q.pending_manual).length;

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Top Header Card */}
      <div className="bg-white rounded-[20px] p-6 shadow-xs border border-slate-200/60 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-3">
            <ClipboardCheck className="h-7 w-7 text-[#2563eb]" />
            Answer Review
          </h1>
          <p className="text-slate-500 text-sm mt-1.5 leading-relaxed font-medium">
            {review.student_name} — {review.subject_name} - {review.test_title}
          </p>
        </div>
        <Badge variant={isPublished ? 'success' : isEvaluated ? 'default' : 'warning'} className="shrink-0">
          {review.status.charAt(0).toUpperCase() + review.status.slice(1)}
        </Badge>
      </div>

      {error && (
        <p className="text-sm text-destructive bg-destructive/10 p-3 rounded-md">{error}</p>
      )}

      {stillPending > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-semibold">
              {stillPending} answer{stillPending === 1 ? '' : 's'} still need marks.
            </p>
            <p className="mt-0.5 leading-relaxed">
              The total below is provisional until you enter them. The result
              cannot be published while any are outstanding.
            </p>
          </div>
        </div>
      )}

      {/* summary */}
      <div className="bg-white rounded-2xl border border-slate-200/60 p-5 shadow-xs grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
        <div>
          <p className="text-muted-foreground font-semibold">Total Marks</p>
          <p className="text-lg font-bold text-indigo-600 mt-1">
            {obtainedTotal.toFixed(2)} / {maxTotal.toFixed(2)}
          </p>
        </div>
        <div>
          <p className="text-muted-foreground font-semibold">Percentage</p>
          <p className="text-lg font-bold text-emerald-600 mt-1">{obtainedPct.toFixed(2)}%</p>
        </div>
        <div>
          <p className="text-muted-foreground font-semibold mb-1">Pass / Fail</p>
          <Badge variant={review.result.passed ? 'success' : 'destructive'}>
            {review.result.passed ? 'Pass' : 'Fail'}
          </Badge>
        </div>
        <div>
          <p className="text-muted-foreground font-semibold">Submitted</p>
          <p className="font-bold text-slate-800 mt-1">
            {review.submitted_at ? new Date(review.submitted_at).toLocaleString() : '--'}
          </p>
        </div>
      </div>

      {/* questions */}
      <div className="space-y-4">
        {review.questions.map((question, idx) => (
          <QuestionReviewCard
            key={question.question_id}
            index={idx}
            question={question}
            value={marks[question.question_id] ?? question.marks_obtained}
            onMarksChange={(value) =>
              setMarks((prev) => ({ ...prev, [question.question_id]: value }))
            }
            disabled={isPublished}
          />
        ))}
      </div>

      {/* actions */}
      <div className="flex flex-wrap items-center justify-end gap-3 pb-8">
        {savedAt !== null && !evaluateMutation.isPending && (
          <span className="flex items-center gap-1 text-sm text-emerald-600 dark:text-emerald-400">
            <CheckCircle2 className="h-4 w-4" /> Evaluation saved
          </span>
        )}
        {pendingOverrides.length > 0 && (
          <span className="text-sm text-muted-foreground">
            {pendingOverrides.length} unsaved mark
            {pendingOverrides.length === 1 ? '' : 's'}
          </span>
        )}
        {!isPublished && (
          <Button
            variant="secondary"
            disabled={evaluateMutation.isPending}
            onClick={() => evaluateMutation.mutate()}
          >
            <CheckCircle2 className="mr-2 h-4 w-4" />
            {evaluateMutation.isPending
              ? 'Saving...'
              : isEvaluated
                ? 'Re-save Evaluation'
                : 'Save Evaluation'}
          </Button>
        )}
        {isEvaluated && (
          <Button
            variant="gradient"
            // Publishing a provisional score would show the student a total
            // missing every manually graded answer, so the button is held shut
            // until the marks are in. The server enforces this too.
            disabled={publishMutation.isPending || stillPending > 0}
            onClick={() => publishMutation.mutate()}
          >
            <Send className="mr-2 h-4 w-4" />
            {publishMutation.isPending ? 'Publishing...' : 'Publish Result'}
          </Button>
        )}
        {isPublished && (
          <Badge variant="success" className="self-center">Result published to student</Badge>
        )}
      </div>
    </div>
  );
}

interface QuestionReviewCardProps {
  index: number;
  question: ReviewQuestion;
  value: string;
  onMarksChange: (value: string) => void;
  disabled: boolean;
}

function QuestionReviewCard({
  index,
  question,
  value,
  onMarksChange,
  disabled,
}: QuestionReviewCardProps) {
  const maxMarks = parseFloat(question.max_marks) || 0;
  const typed = parseFloat(value);
  const overMax = !Number.isNaN(typed) && typed > maxMarks;

  const studentAnswer =
    question.response_text || responseToText(question, question.response);
  const correctAnswer = responseToText(question, question.correct_response);

  return (
    <div className="bg-white rounded-2xl border border-slate-200/60 shadow-xs overflow-hidden">
      <div className="px-5 pt-4 pb-2">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">
            Q{index + 1}. {question.question_text}
          </h3>
          <span
            className={cn(
              'shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold',
              GRADE_STATE_CLASSES[question.grade_state],
            )}
          >
            {GRADE_STATE_LABELS[question.grade_state]}
          </span>
        </div>
        <p className="mt-1 text-xs font-medium text-slate-400">
          {question.question_type.replace(/_/g, ' ')}
          {!question.is_graded && ' · not graded'}
        </p>
      </div>

      <div className="px-5 pb-4 pt-1 space-y-3">
        {question.question_image && (
          <img
            src={question.question_image}
            alt=""
            className="max-h-56 rounded-md border object-contain"
          />
        )}

        {/* The question as the student met it, with their answer selected and
            the key highlighted. One renderer serves all ten types. */}
        <QuestionRenderer
          question={question}
          response={question.response}
          correctResponse={question.correct_response}
          disabled
        />

        {/* Typed answers have nothing to highlight, so show them as text. */}
        {!question.choices && !question.prompts && !question.items && (
          <div className="space-y-1 rounded-xl border border-slate-200 p-3 text-sm">
            <p>
              <span className="font-semibold text-slate-500">Answer given: </span>
              {studentAnswer || <span className="italic text-muted-foreground">Not answered</span>}
            </p>
            {correctAnswer && (
              <p>
                <span className="font-semibold text-slate-500">Accepted: </span>
                <span className="text-emerald-700">{correctAnswer}</span>
              </p>
            )}
            {question.rubric && (
              <p className="text-xs text-muted-foreground">
                <span className="font-semibold">Rubric: </span>
                {question.rubric}
              </p>
            )}
          </div>
        )}

        {question.explanation && (
          <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">
            <span className="font-semibold">Explanation: </span>
            {question.explanation}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-sm font-semibold text-muted-foreground">Marks:</span>
          <input
            type="text"
            inputMode="decimal"
            value={value}
            disabled={disabled}
            onChange={(e) => onMarksChange(e.target.value)}
            className={cn(
              'w-20 rounded-md border px-2 py-1 text-sm tabular-nums disabled:opacity-60',
              overMax ? 'border-destructive text-destructive' : 'border-slate-300',
            )}
          />
          <span className="text-sm font-bold text-slate-800 tabular-nums">
            / {maxMarks.toFixed(1)}
          </span>
          {overMax && (
            <span className="text-xs font-semibold text-destructive">
              Cannot exceed {maxMarks.toFixed(1)}
            </span>
          )}
          {question.pending_manual && (
            <span className="text-xs font-semibold text-sky-700">
              Needs your marks
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
