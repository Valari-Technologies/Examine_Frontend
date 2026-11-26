"""Exam results — auto-calculated on submission, with teacher-controlled visibility."""
from django.conf import settings
from django.db import models

from apps.questions.constants import GradeState


class Result(models.Model):
    session = models.OneToOneField('exams.ExamSession', on_delete=models.CASCADE, related_name='result')
    student = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='results')
    test = models.ForeignKey('tests.Test', on_delete=models.CASCADE, related_name='results')
    assignment = models.ForeignKey('tests.TestAssignment', on_delete=models.CASCADE, related_name='results')

    total_marks = models.DecimalField(max_digits=7, decimal_places=2)
    obtained_marks = models.DecimalField(max_digits=7, decimal_places=2)
    percentage = models.DecimalField(max_digits=5, decimal_places=2)
    passed = models.BooleanField()

    correct_count = models.PositiveIntegerField(default=0)
    wrong_count = models.PositiveIntegerField(default=0)
    unattempted_count = models.PositiveIntegerField(default=0)
    #: Answers that earned some but not all of the marks. Without this, a
    #: partially correct answer would have to be filed as either right or wrong,
    #: and the counters would stop adding up to the number of questions.
    partial_count = models.PositiveIntegerField(default=0)
    #: Answers still waiting on a human grader (essay, short answer, file
    #: upload). While this is above zero the score is provisional, which is why
    #: `show_result_immediately` does not publish such a result.
    pending_manual_count = models.PositiveIntegerField(default=0)

    rank = models.PositiveIntegerField(null=True, blank=True,
                                       help_text='Rank within the assignment (class/section scope)')
    time_taken_seconds = models.PositiveIntegerField()

    is_published = models.BooleanField(default=False, db_index=True,
                                       help_text='Teacher controls when students can see the result')
    published_at = models.DateTimeField(null=True, blank=True)
    calculated_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        db_table = 'results'
        indexes = [
            models.Index(fields=['student', 'is_published']),
            models.Index(fields=['test', 'rank']),
        ]
        constraints = [
            # Defense-in-depth: the scoring/evaluate code already clamps the total
            # to >= 0, but enforce it at the DB so a direct/raw write can never
            # persist a negative aggregate. (Per-question ResultDetail.marks_obtained
            # is intentionally NOT constrained — negative marking stores negatives.)
            models.CheckConstraint(
                check=models.Q(obtained_marks__gte=0),
                name='result_obtained_marks_non_negative',
            ),
            models.CheckConstraint(
                check=models.Q(total_marks__gte=0),
                name='result_total_marks_non_negative',
            ),
            models.CheckConstraint(
                check=models.Q(percentage__gte=0),
                name='result_percentage_non_negative',
            ),
        ]

    def __str__(self):
        return f'Result: {self.student.email} - {self.test.title} ({self.percentage}%)'


class ResultDetail(models.Model):
    """Per-question breakdown of a Result.

    ``grade_state`` is the real outcome of the answer and replaces the
    ``is_correct`` boolean, which could not tell "partially correct" from
    "wrong", or "left blank" from "never shown to this student" — a distinction
    that matters the moment a test draws its questions from a pool.

    ``is_correct`` is still written (``grade_state == 'correct'``) so existing
    reports keep working, and is dropped once nothing reads it.
    """

    result = models.ForeignKey(Result, on_delete=models.CASCADE, related_name='details')
    question = models.ForeignKey('questions.Question', on_delete=models.PROTECT, related_name='+')

    #: What the student answered, in the shape documented in apps.questions.scoring.
    response = models.JSONField(default=dict, blank=True)
    #: The key at the time of grading, same shape. Snapshotted so a review screen
    #: shows what the answer was marked against, even if the question is edited
    #: afterwards.
    correct_response = models.JSONField(default=dict, blank=True)
    response_text = models.TextField(blank=True, default='')

    grade_state = models.CharField(
        max_length=20,
        choices=GradeState.CHOICES,
        default=GradeState.INCORRECT,
        db_index=True,
    )
    #: Set when the answer needs a human grader (essay, short answer, file
    #: upload) and no mark has been entered yet.
    pending_manual = models.BooleanField(default=False, db_index=True)

    # -- Legacy mirrors, written but never read for grading. --
    selected_option = models.CharField(max_length=1, null=True, blank=True)
    correct_option = models.CharField(max_length=1, blank=True, default='')
    is_correct = models.BooleanField(default=False)

    marks_obtained = models.DecimalField(max_digits=5, decimal_places=2)
    #: The marks this question was worth for this student, after any
    #: TestQuestion.marks_override. Stored so "6 / 8" can be shown per question
    #: and so analytics need not re-derive the denominator.
    max_marks = models.DecimalField(max_digits=5, decimal_places=2, default=0)

    class Meta:
        db_table = 'result_details'
        unique_together = (('result', 'question'),)
        indexes = [
            models.Index(fields=['result']),
            models.Index(fields=['question', 'grade_state']),
        ]
