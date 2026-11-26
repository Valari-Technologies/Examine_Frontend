"""The three data migrations that carry existing rows into the typed engine.

These run exactly once against real data — a question bank, in-flight exam
sessions and every historical result — and a mistake in one of them is a silent
data-correctness bug rather than a crash. Until now they had only ever executed
against the empty tables of a freshly created test database, which proves they
parse but not that they transform anything.

Each migration's ``backfill``/``unbackfill`` is called directly with the real
app registry standing in for the historical one. That substitution is sound
here because the structural migration (``0003`` in each app) precedes these,
so the historical models these functions see are field-for-field the current
ones. If a later migration changes any of the fields they touch, these tests
stop being representative and should be rewritten against
``MigrationExecutor``.
"""
import importlib
from decimal import Decimal

from django.apps import apps as django_apps
from django.test import TestCase

from apps.exams.models import ExamAnswer
from apps.questions.models import Question, QuestionOption
from apps.results.models import ResultDetail

from . import factories


class _RealApps:
    """Stands in for the historical app registry a migration is handed."""

    @staticmethod
    def get_model(app_label, model_name):
        return django_apps.get_model(app_label, model_name)


def _migration(dotted: str):
    """Import a migration module whose name starts with a digit."""
    return importlib.import_module(dotted)


QUESTIONS_0004 = _migration('apps.questions.migrations.0004_backfill_question_options')
EXAMS_0004 = _migration('apps.exams.migrations.0004_backfill_answer_response')
RESULTS_0004 = _migration('apps.results.migrations.0004_backfill_result_detail_response')


class _GraphBase(TestCase):
    def setUp(self):
        self.school = factories.make_school()
        self.klass = factories.make_class(self.school)
        self.section = factories.make_section(self.school, self.klass)
        self.subject = factories.make_subject(self.school, self.klass)
        self.chapter = factories.make_chapter(self.subject)
        self.teacher = factories.make_user('teacher', self.school)
        self.student = factories.make_student(self.school, self.klass, self.section)

    def _legacy_question(self, correct='c', texts=('4', '3', '5', '6')) -> Question:
        """A question as it existed before the typed engine: columns, no rows."""
        question = Question.objects.create(
            school=self.school,
            subject=self.subject,
            chapter=self.chapter,
            created_by=self.teacher,
            question_text='2 + 2 = ?',
            option_a=texts[0],
            option_b=texts[1],
            option_c=texts[2],
            option_d=texts[3],
            correct_option=correct,
            marks=Decimal('2'),
        )
        # The factory now creates option rows; a pre-migration question has none.
        question.options.all().delete()
        return question


class QuestionOptionBackfillTests(_GraphBase):
    def test_four_columns_become_four_choice_rows(self):
        question = self._legacy_question(correct='c')

        QUESTIONS_0004.backfill(_RealApps, None)

        rows = list(question.options.filter(role='choice').order_by('order'))
        self.assertEqual([r.order for r in rows], [1, 2, 3, 4])
        self.assertEqual([r.text for r in rows], ['4', '3', '5', '6'])

    def test_the_correct_letter_becomes_the_key(self):
        question = self._legacy_question(correct='c')

        QUESTIONS_0004.backfill(_RealApps, None)

        correct = question.options.filter(is_correct=True)
        self.assertEqual(correct.count(), 1)
        # 'c' is the third column, so order 3.
        self.assertEqual(correct.get().order, 3)
        self.assertEqual(correct.get().text, '5')

    def test_an_empty_column_is_not_carried_over(self):
        """An option with no text is not something a student could ever pick."""
        question = self._legacy_question(correct='a', texts=('4', '3', '', ''))

        QUESTIONS_0004.backfill(_RealApps, None)

        self.assertEqual(question.options.count(), 2)
        self.assertEqual(
            sorted(question.options.values_list('order', flat=True)), [1, 2],
        )

    def test_running_it_twice_does_not_duplicate_rows(self):
        """Re-running a migration after a partial failure must be safe."""
        question = self._legacy_question()

        QUESTIONS_0004.backfill(_RealApps, None)
        QUESTIONS_0004.backfill(_RealApps, None)

        self.assertEqual(question.options.count(), 4)

    def test_it_leaves_already_migrated_questions_alone(self):
        already = factories.make_question(self.school, self.subject, self.chapter)
        original_ids = set(already.options.values_list('pk', flat=True))

        QUESTIONS_0004.backfill(_RealApps, None)

        self.assertEqual(set(already.options.values_list('pk', flat=True)), original_ids)

    def test_reverse_removes_what_it_created(self):
        self._legacy_question()
        QUESTIONS_0004.backfill(_RealApps, None)

        QUESTIONS_0004.unbackfill(_RealApps, None)

        self.assertEqual(QuestionOption.objects.count(), 0)

    def test_the_legacy_columns_are_left_untouched(self):
        """They are the only copy of the data until a later release drops them."""
        question = self._legacy_question(correct='c')

        QUESTIONS_0004.backfill(_RealApps, None)

        question.refresh_from_db()
        self.assertEqual(question.option_a, '4')
        self.assertEqual(question.correct_option, 'c')


class AnswerResponseBackfillTests(_GraphBase):
    """An exam in progress during the deploy must not lose its answers."""

    def setUp(self):
        super().setUp()
        self.question = self._legacy_question(correct='c')
        self.test = factories.make_test(
            self.school, self.subject, self.klass, self.teacher,
            questions=[self.question],
        )
        self.assignment = factories.make_assignment(self.test, self.klass, self.teacher)
        self.session = factories.make_session(
            self.student, self.assignment, self.test, status='in_progress',
        )

    def _answer(self, letter) -> ExamAnswer:
        return ExamAnswer.objects.create(
            session=self.session,
            question=self.question,
            selected_option=letter,
            response={},
            response_text='',
        )

    def test_a_stored_letter_becomes_a_typed_response(self):
        answer = self._answer('c')
        QUESTIONS_0004.backfill(_RealApps, None)

        EXAMS_0004.backfill(_RealApps, None)

        answer.refresh_from_db()
        expected = self.question.options.get(role='choice', order=3)
        self.assertEqual(answer.response, {'option_ids': [expected.pk]})
        self.assertEqual(answer.response_text, '5')

    def test_an_unanswered_row_stays_blank(self):
        answer = self._answer(None)
        QUESTIONS_0004.backfill(_RealApps, None)

        EXAMS_0004.backfill(_RealApps, None)

        answer.refresh_from_db()
        self.assertEqual(answer.response, {})

    def test_a_letter_with_no_matching_option_is_left_blank(self):
        """Inventing an option id here would mis-grade on the next re-score."""
        self.question.option_d = ''
        self.question.save(update_fields=['option_d'])
        answer = self._answer('d')
        QUESTIONS_0004.backfill(_RealApps, None)

        EXAMS_0004.backfill(_RealApps, None)

        answer.refresh_from_db()
        self.assertEqual(answer.response, {})

    def test_the_migrated_answer_scores_the_same_as_before(self):
        """The point of the whole exercise: the mark must not move."""
        from apps.questions.scoring import score_response

        answer = self._answer('c')
        QUESTIONS_0004.backfill(_RealApps, None)
        EXAMS_0004.backfill(_RealApps, None)
        answer.refresh_from_db()

        question = (
            Question.objects
            .prefetch_related('options')
            .select_related('answer_key')
            .get(pk=self.question.pk)
        )
        outcome = score_response(question, answer.response, Decimal('2'))

        self.assertEqual(outcome.state, 'correct')
        self.assertEqual(outcome.awarded, Decimal('2'))


class ResultDetailBackfillTests(_GraphBase):
    """Published results must keep rendering, with marks that still add up."""

    def setUp(self):
        super().setUp()
        self.question = self._legacy_question(correct='c')
        self.test = factories.make_test(
            self.school, self.subject, self.klass, self.teacher,
            questions=[self.question],
        )
        self.assignment = factories.make_assignment(self.test, self.klass, self.teacher)
        self.session = factories.make_session(self.student, self.assignment, self.test)
        self.result = factories.make_result(self.session)

    def _detail(self, selected, is_correct, marks) -> ResultDetail:
        return ResultDetail.objects.create(
            result=self.result,
            question=self.question,
            selected_option=selected,
            correct_option='c',
            is_correct=is_correct,
            marks_obtained=Decimal(marks),
            max_marks=Decimal('0'),
        )

    def test_a_correct_row_becomes_grade_state_correct(self):
        detail = self._detail('c', True, '2')
        QUESTIONS_0004.backfill(_RealApps, None)

        RESULTS_0004.backfill(_RealApps, None)

        detail.refresh_from_db()
        self.assertEqual(detail.grade_state, 'correct')
        expected = self.question.options.get(role='choice', order=3)
        self.assertEqual(detail.response, {'option_ids': [expected.pk]})
        self.assertEqual(detail.correct_response, {'option_ids': [expected.pk]})

    def test_a_wrong_row_becomes_grade_state_incorrect(self):
        detail = self._detail('a', False, '0')
        QUESTIONS_0004.backfill(_RealApps, None)

        RESULTS_0004.backfill(_RealApps, None)

        detail.refresh_from_db()
        self.assertEqual(detail.grade_state, 'incorrect')
        self.assertEqual(detail.response_text, '4')

    def test_a_blank_row_becomes_unanswered_not_incorrect(self):
        """"Left blank" and "attempted and got it wrong" are different facts."""
        detail = self._detail(None, False, '0')
        QUESTIONS_0004.backfill(_RealApps, None)

        RESULTS_0004.backfill(_RealApps, None)

        detail.refresh_from_db()
        self.assertEqual(detail.grade_state, 'unanswered')
        self.assertEqual(detail.response, {})

    def test_max_marks_is_recovered_from_the_question(self):
        """Without this every historical answer would read "2 / 0"."""
        detail = self._detail('c', True, '2')
        QUESTIONS_0004.backfill(_RealApps, None)

        RESULTS_0004.backfill(_RealApps, None)

        detail.refresh_from_db()
        self.assertEqual(detail.max_marks, Decimal('2.00'))

    def test_max_marks_prefers_the_tests_own_override(self):
        """A test may weight a question differently from the bank."""
        from apps.tests.models import TestQuestion

        TestQuestion.objects.filter(
            test=self.test, question=self.question,
        ).update(marks_override=Decimal('5'))
        detail = self._detail('c', True, '5')
        QUESTIONS_0004.backfill(_RealApps, None)

        RESULTS_0004.backfill(_RealApps, None)

        detail.refresh_from_db()
        self.assertEqual(detail.max_marks, Decimal('5.00'))

    def test_no_historical_row_is_marked_partial_or_pending(self):
        """Neither state was expressible before, so none can be legitimate."""
        self._detail('c', True, '2')
        QUESTIONS_0004.backfill(_RealApps, None)

        RESULTS_0004.backfill(_RealApps, None)

        self.assertFalse(
            ResultDetail.objects.filter(
                grade_state__in=('partial', 'pending_manual', 'not_seen'),
            ).exists()
        )
        self.assertFalse(ResultDetail.objects.filter(pending_manual=True).exists())
