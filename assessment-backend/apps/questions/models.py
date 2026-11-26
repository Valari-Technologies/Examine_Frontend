"""Question Bank — a typed, multi-format question engine.

Historically a Question *was* a four-option single-answer MCQ: the options lived
in four columns (``option_a`` .. ``option_d``) and the key was a single character
in ``correct_option``. That shape made every other format impossible to express,
so it has been replaced by three pieces:

- ``Question.question_type`` — what kind of question this is.
- ``QuestionOption`` — the rows a question offers (choices, matching pairs,
  orderable items). Replaces the four option columns.
- ``QuestionAnswerKey`` — the key for the types options cannot express
  (fill-in-the-blank, numeric, and the rubric for manually graded answers).

The legacy ``option_a`` .. ``option_d`` / ``correct_option`` columns are still
present and still populated for existing rows: migration 0004 copies them into
``QuestionOption`` rows, and they are dropped only once nothing reads them. Do
not write new code against them — read ``question.options`` instead.

Response payloads (what a student submits) and scoring live in
``apps.questions.scoring``, which is the single place that knows how each type
is graded.
"""
import re

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class Question(models.Model):
    class Difficulty(models.TextChoices):
        EASY = 'easy', 'Easy'
        MEDIUM = 'medium', 'Medium'
        HARD = 'hard', 'Hard'

    class Type(models.TextChoices):
        """The question formats the engine can deliver and score.

        The value is the key the scoring registry dispatches on, so these
        strings are part of the API contract — rename one and every stored
        question of that type stops scoring.
        """

        MCQ_SINGLE = 'mcq_single', 'Multiple choice (choose one)'
        MCQ_MULTI = 'mcq_multi', 'Multiple choice (choose many)'
        TRUE_FALSE = 'true_false', 'True/False'
        FILL_BLANK = 'fill_blank', 'Fill in the blank'
        NUMERIC = 'numeric', 'Numeric'
        MATCHING = 'matching', 'Matching'
        ORDERING = 'ordering', 'Ordering'
        SHORT_ANSWER = 'short_answer', 'Short answer'
        ESSAY = 'essay', 'Essay'
        FILE_UPLOAD = 'file_upload', 'File upload'

    class ScoringMode(models.TextChoices):
        ALL_OR_NOTHING = 'all_or_nothing', 'All or nothing'
        PARTIAL = 'partial', 'Partial credit'

    #: Types whose answer cannot be graded by a machine — they score 0 and are
    #: flagged ``pending_manual`` until a teacher enters marks.
    MANUALLY_GRADED_TYPES = frozenset({
        Type.SHORT_ANSWER,
        Type.ESSAY,
        Type.FILE_UPLOAD,
    })

    #: Types whose answer rows live in ``QuestionOption``.
    OPTION_BASED_TYPES = frozenset({
        Type.MCQ_SINGLE,
        Type.MCQ_MULTI,
        Type.TRUE_FALSE,
        Type.MATCHING,
        Type.ORDERING,
    })

    #: Types that need a ``QuestionAnswerKey`` row to be gradable.
    KEYED_TYPES = frozenset({
        Type.FILL_BLANK,
        Type.NUMERIC,
    })

    #: Types where awarding part of the marks is meaningful. For anything else
    #: ``scoring_mode`` is ignored — there are no independent sub-parts to split.
    PARTIAL_CREDIT_CAPABLE_TYPES = frozenset({
        Type.MCQ_MULTI,
        Type.MATCHING,
        Type.ORDERING,
    })

    class CorrectOption(models.TextChoices):
        """Legacy. The letter key of the old four-column shape."""

        A = 'a', 'A'
        B = 'b', 'B'
        C = 'c', 'C'
        D = 'd', 'D'

    school = models.ForeignKey('schools.School', on_delete=models.CASCADE, related_name='questions')
    subject = models.ForeignKey('academics.Subject', on_delete=models.CASCADE, related_name='questions')
    chapter = models.ForeignKey('academics.Chapter', on_delete=models.CASCADE, related_name='questions')
    lesson = models.CharField(max_length=255, blank=True, default='')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='+')

    question_type = models.CharField(
        max_length=20,
        choices=Type.choices,
        default=Type.MCQ_SINGLE,
        db_index=True,
        help_text='Determines how the question is rendered and scored.',
    )
    question_text = models.TextField()
    question_image = models.ImageField(upload_to='questions/', null=True, blank=True)

    is_graded = models.BooleanField(
        default=True,
        help_text='False for survey/opinion questions: the answer is recorded but worth no marks.',
    )
    scoring_mode = models.CharField(
        max_length=20,
        choices=ScoringMode.choices,
        default=ScoringMode.ALL_OR_NOTHING,
        help_text='Partial credit applies only to multi-part types (choose-many, matching, ordering).',
    )

    # -- Legacy option columns. See the module docstring: these are retained so
    # the 0004 backfill stays re-runnable and reversible, and are dropped once
    # nothing reads them. `options` is the source of truth. --
    option_a = models.CharField(max_length=500, blank=True, default='')
    option_b = models.CharField(max_length=500, blank=True, default='')
    option_c = models.CharField(max_length=500, blank=True, default='')
    option_d = models.CharField(max_length=500, blank=True, default='')
    option_a_image = models.ImageField(upload_to='questions/options/', null=True, blank=True)
    option_b_image = models.ImageField(upload_to='questions/options/', null=True, blank=True)
    option_c_image = models.ImageField(upload_to='questions/options/', null=True, blank=True)
    option_d_image = models.ImageField(upload_to='questions/options/', null=True, blank=True)
    correct_option = models.CharField(
        max_length=1, choices=CorrectOption.choices, blank=True, default='',
    )

    explanation = models.TextField(blank=True)

    difficulty = models.CharField(max_length=10, choices=Difficulty.choices, default=Difficulty.MEDIUM, db_index=True)
    marks = models.DecimalField(max_digits=5, decimal_places=2, default=1)
    negative_marks = models.DecimalField(max_digits=5, decimal_places=2, default=0)

    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        db_table = 'questions'
        ordering = ('-created_at',)
        indexes = [
            models.Index(fields=['school', 'subject', 'difficulty']),
            models.Index(fields=['chapter', 'difficulty']),
            models.Index(fields=['is_active']),
            models.Index(fields=['school', 'question_type']),
        ]

    def __str__(self):
        return f'Q{self.id} [{self.question_type}]: {self.question_text[:60]}...'

    # -- Type predicates. Serializers, the exam delivery payload and the scoring
    # registry all ask these rather than re-deriving the same set membership. --

    @property
    def is_option_based(self) -> bool:
        return self.question_type in self.OPTION_BASED_TYPES

    @property
    def is_manually_graded(self) -> bool:
        return self.question_type in self.MANUALLY_GRADED_TYPES

    @property
    def needs_answer_key(self) -> bool:
        return self.question_type in self.KEYED_TYPES

    @property
    def supports_partial_credit(self) -> bool:
        return self.question_type in self.PARTIAL_CREDIT_CAPABLE_TYPES

    @property
    def awards_partial_credit(self) -> bool:
        """Partial credit is honoured only where the type has separable parts."""
        return (
            self.scoring_mode == self.ScoringMode.PARTIAL
            and self.supports_partial_credit
        )


class QuestionOption(models.Model):
    """One row a question offers: a choice, a matching item, or a sortable item.

    Replaces ``Question.option_a`` .. ``option_d``. How a row is interpreted
    depends on ``role``:

    - ``choice``   — a selectable answer (choose-one, choose-many, true/false).
                     ``is_correct`` marks the key.
    - ``prompt``   — the left column of a matching question. ``match_key`` holds
                     the key of the ``match`` row it pairs with.
    - ``match``    — the right column of a matching question. ``match_key`` is
                     its own identity, which a ``prompt`` points at.
    - ``sequence`` — an item of an ordering question. ``order`` is its position
                     in the *correct* sequence.

    Pairing by ``match_key`` rather than by option id is deliberate: a teacher
    can reorder or re-import the right column without silently rewiring every
    pair, and two prompts may legitimately share one correct match.
    """

    class Role(models.TextChoices):
        CHOICE = 'choice', 'Choice'
        PROMPT = 'prompt', 'Matching prompt'
        MATCH = 'match', 'Matching answer'
        SEQUENCE = 'sequence', 'Sequence item'

    question = models.ForeignKey(Question, on_delete=models.CASCADE, related_name='options')
    role = models.CharField(max_length=10, choices=Role.choices, default=Role.CHOICE)
    order = models.PositiveSmallIntegerField(
        help_text='Display order; for sequence items, the position in the correct order.',
    )
    text = models.TextField(blank=True, default='')
    image = models.ImageField(upload_to='questions/options/', null=True, blank=True)
    is_correct = models.BooleanField(
        default=False,
        help_text='Marks the key for choice rows. Unused for prompt/match/sequence.',
    )
    match_key = models.CharField(
        max_length=40,
        blank=True,
        default='',
        help_text='Pairs a matching prompt with its answer row.',
    )
    is_pinned = models.BooleanField(
        default=False,
        help_text='Keep this row in place when the test shuffles answer choices.',
    )

    class Meta:
        db_table = 'question_options'
        ordering = ('question', 'role', 'order')
        indexes = [
            models.Index(fields=['question', 'role']),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=['question', 'role', 'order'],
                name='question_option_unique_order_per_role',
            ),
        ]

    def __str__(self):
        return f'{self.role}#{self.order} of Q{self.question_id}: {self.text[:40]}'

    def clean(self):
        if not self.text and not self.image:
            raise ValidationError('An option needs either text or an image.')


class QuestionAnswerKey(models.Model):
    """The key for types whose answer is typed rather than selected.

    One row per question, for fill-in-the-blank and numeric questions, and for
    carrying the ``rubric`` shown to whoever grades a short answer or essay by
    hand. Option-based types never have one.
    """

    class MatchMode(models.TextChoices):
        EXACT = 'exact', 'Exact match'
        CONTAINS = 'contains', 'Contains'
        REGEX = 'regex', 'Regular expression'

    question = models.OneToOneField(Question, on_delete=models.CASCADE, related_name='answer_key')

    # Fill-in-the-blank / short answer.
    accepted_values = models.JSONField(
        default=list,
        blank=True,
        help_text='List of accepted strings. Any one of them scores full marks.',
    )
    case_sensitive = models.BooleanField(default=False)
    trim_whitespace = models.BooleanField(default=True)
    match_mode = models.CharField(max_length=10, choices=MatchMode.choices, default=MatchMode.EXACT)

    # Numeric.
    numeric_value = models.DecimalField(max_digits=18, decimal_places=6, null=True, blank=True)
    numeric_tolerance = models.DecimalField(
        max_digits=18, decimal_places=6, default=0,
        help_text='Absolute tolerance: |answer - numeric_value| <= tolerance scores full marks.',
    )

    # Manually graded types.
    rubric = models.TextField(blank=True, default='', help_text='Guidance shown to the grader.')

    class Meta:
        db_table = 'question_answer_keys'

    def __str__(self):
        return f'AnswerKey<Q{self.question_id}>'

    def clean(self):
        if self.numeric_tolerance is not None and self.numeric_tolerance < 0:
            raise ValidationError({'numeric_tolerance': 'Tolerance cannot be negative.'})
        if self.match_mode == self.MatchMode.REGEX:
            for value in self.accepted_values or []:
                try:
                    re.compile(value)
                except re.error as exc:
                    raise ValidationError(
                        {'accepted_values': f'Invalid regular expression {value!r}: {exc}'}
                    )
