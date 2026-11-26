"""Grading a session: turn stored answers into a score.

This used to be inlined in ``ExamSessionViewSet._perform_submit``, which meant
the only way to score a session was to submit it. Three callers now need the
same arithmetic — submission, a teacher's manual marks, and re-grading after an
answer key is corrected — so it lives here and they share one implementation.

The engine itself (what makes an answer right) is ``apps.questions.scoring``.
This module only decides what a *session* is worth: which questions count
toward the total, how the counters add up, and whether the score is final.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from decimal import Decimal

from apps.questions.constants import GradeState
from apps.questions.scoring import response_to_text, score_response
from apps.results.models import ResultDetail
from apps.tests.models import TestQuestion

from .models import ExamAnswer, ExamSession

logger = logging.getLogger(__name__)

ZERO = Decimal('0')


@dataclass
class GradedSession:
    """The computed score for one session, before it is persisted."""

    total_marks: Decimal = ZERO
    obtained_marks: Decimal = ZERO
    percentage: Decimal = ZERO
    passed: bool = False
    correct_count: int = 0
    wrong_count: int = 0
    unattempted_count: int = 0
    partial_count: int = 0
    pending_manual_count: int = 0
    details: list[ResultDetail] = field(default_factory=list)

    @property
    def is_provisional(self) -> bool:
        """True while a human still has marks to enter.

        A provisional score must not be published: it is missing the marks for
        every essay in the paper, so publishing it would show the student a
        score they did not get.
        """
        return self.pending_manual_count > 0


def effective_marks_map(test_id: int) -> dict[int, Decimal]:
    """question_id -> what that question is worth on this test.

    ``TestQuestion.marks_override`` wins over ``Question.marks``: a test may
    weight a question differently from the bank.
    """
    marks: dict[int, Decimal] = {}
    rows = (
        TestQuestion.objects
        .filter(test_id=test_id)
        .values('question_id', 'marks_override', 'question__marks')
    )
    for row in rows:
        override = row['marks_override']
        marks[row['question_id']] = Decimal(
            str(override if override is not None else row['question__marks'])
        )
    return marks


def grade_session(session: ExamSession) -> GradedSession:
    """Score every answer in *session* and return the totals.

    Nothing is written: the caller decides whether to create a Result or update
    an existing one. ``details`` come back with ``result`` unset.
    """
    test = session.test
    marks_map = effective_marks_map(test.pk)

    answers = (
        ExamAnswer.objects
        .filter(session=session)
        .select_related('question', 'question__answer_key')
        .prefetch_related('question__options')
    )

    graded = GradedSession()

    for answer in answers:
        question = answer.question
        max_marks = marks_map.get(question.pk, Decimal(str(question.marks)))

        outcome = score_response(question, answer.response, max_marks)

        # An ungraded (survey) question is worth nothing, so it must not enter
        # the denominator either — otherwise every student is capped below 100%
        # by a question that was never worth marks.
        if question.is_graded:
            graded.total_marks += max_marks
            graded.obtained_marks += outcome.awarded

        if outcome.state == GradeState.CORRECT:
            graded.correct_count += 1
        elif outcome.state == GradeState.PARTIAL:
            graded.partial_count += 1
        elif outcome.state == GradeState.INCORRECT:
            graded.wrong_count += 1
        elif outcome.state == GradeState.UNANSWERED:
            graded.unattempted_count += 1
        elif outcome.state == GradeState.PENDING_MANUAL:
            graded.pending_manual_count += 1

        graded.details.append(
            ResultDetail(
                question=question,
                response=answer.response or {},
                correct_response=outcome.correct_response,
                response_text=answer.response_text or response_to_text(
                    question, answer.response,
                ),
                grade_state=outcome.state,
                pending_manual=outcome.needs_manual,
                marks_obtained=outcome.awarded,
                max_marks=max_marks,
                # Legacy mirrors, kept in step so old reports keep reading.
                selected_option=answer.selected_option,
                correct_option=question.correct_option or '',
                is_correct=outcome.is_correct,
            )
        )

    # A wrong answer can push the running total below zero under negative
    # marking; a negative overall score is not a thing we report.
    if graded.obtained_marks < ZERO:
        graded.obtained_marks = ZERO

    graded.percentage = (
        round(graded.obtained_marks / graded.total_marks * 100, 2)
        if graded.total_marks > ZERO else ZERO
    )
    graded.passed = graded.obtained_marks >= Decimal(str(test.passing_marks))

    return graded
