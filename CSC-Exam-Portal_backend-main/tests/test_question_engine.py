"""The multi-format question engine: scoring, validation and delivery.

Covers the pieces that replaced "compare one character to Question.correct_option":

- :mod:`apps.questions.scoring` — one scorer per question type, partial credit,
  negative marking, and the states an answer can end in.
- :mod:`apps.questions.delivery` — the payload a taker receives, and the answer
  key never appearing in it.
- the submit path — totals, counters, and a paper that is not fully scored
  refusing to publish itself.
"""
from decimal import Decimal

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APITestCase

from apps.exams.models import ExamSession
from apps.questions.constants import GradeState
from apps.questions.delivery import serialize_question
from apps.questions.models import Question, QuestionAnswerKey, QuestionOption
from apps.questions.scoring import (
    ResponseError,
    build_correct_response,
    response_to_text,
    score_response,
    validate_response,
)
from apps.results.models import Result

from . import factories

MARKS = Decimal('10')


class _EngineBase(TestCase):
    """A school/subject/chapter graph plus helpers to build typed questions."""

    def setUp(self):
        self.school = factories.make_school()
        self.klass = factories.make_class(self.school)
        self.section = factories.make_section(self.school, self.klass)
        self.subject = factories.make_subject(self.school, self.klass)
        self.chapter = factories.make_chapter(self.subject)
        self.teacher = factories.make_user('teacher', self.school)

    def _question(self, question_type, **kwargs) -> Question:
        defaults = {
            'school': self.school,
            'subject': self.subject,
            'chapter': self.chapter,
            'created_by': self.teacher,
            'question_type': question_type,
            'question_text': f'A {question_type} question',
            'marks': MARKS,
        }
        defaults.update(kwargs)
        return Question.objects.create(**defaults)

    @staticmethod
    def _options(question, role, specs) -> list[QuestionOption]:
        """specs: list of (text, is_correct, match_key)."""
        return [
            QuestionOption.objects.create(
                question=question,
                role=role,
                order=index,
                text=text,
                is_correct=is_correct,
                match_key=match_key,
            )
            for index, (text, is_correct, match_key) in enumerate(specs, start=1)
        ]

    def _score(self, question, response):
        # Refetched so the scorers read through the same prefetch path the
        # real callers use, rather than an in-memory object graph.
        question = (
            Question.objects
            .select_related('answer_key')
            .prefetch_related('options')
            .get(pk=question.pk)
        )
        return score_response(question, response, MARKS)


# ---------------------------------------------------------------------------
# Choice types
# ---------------------------------------------------------------------------

class SingleChoiceScoringTests(_EngineBase):
    def setUp(self):
        super().setUp()
        self.question = self._question(Question.Type.MCQ_SINGLE)
        self.a, self.b, self.c = self._options(
            self.question,
            QuestionOption.Role.CHOICE,
            [('right', True, ''), ('wrong', False, ''), ('also wrong', False, '')],
        )

    def test_correct_option_scores_full_marks(self):
        outcome = self._score(self.question, {'option_ids': [self.a.pk]})

        self.assertEqual(outcome.state, GradeState.CORRECT)
        self.assertEqual(outcome.awarded, MARKS)

    def test_wrong_option_scores_nothing(self):
        outcome = self._score(self.question, {'option_ids': [self.b.pk]})

        self.assertEqual(outcome.state, GradeState.INCORRECT)
        self.assertEqual(outcome.awarded, Decimal('0'))

    def test_blank_is_unanswered_and_never_penalised(self):
        """Leaving it blank must not cost marks, even with negative marking on."""
        self.question.negative_marks = Decimal('2')
        self.question.save(update_fields=['negative_marks'])

        outcome = self._score(self.question, {})

        self.assertEqual(outcome.state, GradeState.UNANSWERED)
        self.assertEqual(outcome.awarded, Decimal('0'))

    def test_negative_marking_applies_only_to_a_wrong_attempt(self):
        self.question.negative_marks = Decimal('2.5')
        self.question.save(update_fields=['negative_marks'])

        outcome = self._score(self.question, {'option_ids': [self.b.pk]})

        self.assertEqual(outcome.awarded, Decimal('-2.5'))

    def test_selecting_two_options_is_wrong_not_partially_right(self):
        """A choose-one answered with two ticks is not a near miss."""
        outcome = self._score(self.question, {'option_ids': [self.a.pk, self.b.pk]})

        self.assertEqual(outcome.state, GradeState.INCORRECT)

    def test_correct_response_names_the_key(self):
        question = (
            Question.objects.prefetch_related('options').get(pk=self.question.pk)
        )
        self.assertEqual(build_correct_response(question), {'option_ids': [self.a.pk]})


class MultiChoiceScoringTests(_EngineBase):
    def setUp(self):
        super().setUp()
        self.question = self._question(
            Question.Type.MCQ_MULTI, scoring_mode=Question.ScoringMode.PARTIAL,
        )
        self.c1, self.c2, self.w1, self.w2 = self._options(
            self.question,
            QuestionOption.Role.CHOICE,
            [('r1', True, ''), ('r2', True, ''), ('w1', False, ''), ('w2', False, '')],
        )

    def test_all_correct_and_nothing_else_scores_full(self):
        outcome = self._score(self.question, {'option_ids': [self.c1.pk, self.c2.pk]})

        self.assertEqual(outcome.state, GradeState.CORRECT)
        self.assertEqual(outcome.awarded, MARKS)

    def test_partial_credit_awards_a_pro_rata_share(self):
        outcome = self._score(self.question, {'option_ids': [self.c1.pk]})

        self.assertEqual(outcome.state, GradeState.PARTIAL)
        self.assertEqual(outcome.awarded, Decimal('5.00'))

    def test_a_wrong_tick_cancels_a_right_one(self):
        outcome = self._score(
            self.question, {'option_ids': [self.c1.pk, self.c2.pk, self.w1.pk]},
        )

        self.assertEqual(outcome.state, GradeState.PARTIAL)
        self.assertEqual(outcome.awarded, Decimal('5.00'))

    def test_ticking_everything_scores_nothing(self):
        """Otherwise selecting every box would be a guaranteed full mark."""
        outcome = self._score(
            self.question,
            {'option_ids': [self.c1.pk, self.c2.pk, self.w1.pk, self.w2.pk]},
        )

        self.assertEqual(outcome.state, GradeState.INCORRECT)
        self.assertEqual(outcome.awarded, Decimal('0'))

    def test_all_or_nothing_mode_gives_no_credit_for_a_subset(self):
        self.question.scoring_mode = Question.ScoringMode.ALL_OR_NOTHING
        self.question.save(update_fields=['scoring_mode'])

        outcome = self._score(self.question, {'option_ids': [self.c1.pk]})

        self.assertEqual(outcome.state, GradeState.INCORRECT)
        self.assertEqual(outcome.awarded, Decimal('0'))


# ---------------------------------------------------------------------------
# Typed-answer types
# ---------------------------------------------------------------------------

class FillBlankScoringTests(_EngineBase):
    def _with_key(self, **key_kwargs) -> Question:
        question = self._question(Question.Type.FILL_BLANK)
        QuestionAnswerKey.objects.create(question=question, **key_kwargs)
        return question

    def test_exact_match_ignores_case_and_surrounding_space_by_default(self):
        question = self._with_key(accepted_values=['Paris'])

        self.assertEqual(
            self._score(question, {'text': '  paris '}).state, GradeState.CORRECT,
        )

    def test_case_sensitive_key_rejects_the_wrong_case(self):
        question = self._with_key(accepted_values=['Paris'], case_sensitive=True)

        self.assertEqual(
            self._score(question, {'text': 'paris'}).state, GradeState.INCORRECT,
        )

    def test_any_accepted_value_scores(self):
        question = self._with_key(accepted_values=['H2O', 'water'])

        self.assertEqual(
            self._score(question, {'text': 'water'}).state, GradeState.CORRECT,
        )

    def test_contains_mode_matches_a_substring(self):
        question = self._with_key(
            accepted_values=['photosynthesis'],
            match_mode=QuestionAnswerKey.MatchMode.CONTAINS,
        )

        outcome = self._score(
            question, {'text': 'It is called photosynthesis, I think'},
        )

        self.assertEqual(outcome.state, GradeState.CORRECT)

    def test_regex_mode_matches_a_pattern(self):
        question = self._with_key(
            accepted_values=[r'4|four'],
            match_mode=QuestionAnswerKey.MatchMode.REGEX,
        )

        self.assertEqual(self._score(question, {'text': 'four'}).state, GradeState.CORRECT)
        self.assertEqual(self._score(question, {'text': 'five'}).state, GradeState.INCORRECT)

    def test_a_question_with_no_key_is_flagged_not_marked_wrong(self):
        """An authoring mistake must not silently score every student zero."""
        question = self._question(Question.Type.FILL_BLANK)

        outcome = self._score(question, {'text': 'anything'})

        self.assertEqual(outcome.state, GradeState.PENDING_MANUAL)
        self.assertTrue(outcome.needs_manual)


class NumericScoringTests(_EngineBase):
    def _with_key(self, value, tolerance='0') -> Question:
        question = self._question(Question.Type.NUMERIC)
        QuestionAnswerKey.objects.create(
            question=question,
            numeric_value=Decimal(value),
            numeric_tolerance=Decimal(tolerance),
        )
        return question

    def test_exact_value_scores(self):
        question = self._with_key('3.14')

        self.assertEqual(
            self._score(question, {'value': '3.14'}).state, GradeState.CORRECT,
        )

    def test_value_inside_tolerance_scores(self):
        question = self._with_key('3.14', tolerance='0.01')

        self.assertEqual(
            self._score(question, {'value': '3.15'}).state, GradeState.CORRECT,
        )

    def test_value_outside_tolerance_does_not(self):
        question = self._with_key('3.14', tolerance='0.01')

        self.assertEqual(
            self._score(question, {'value': '3.20'}).state, GradeState.INCORRECT,
        )

    def test_decimal_comparison_is_exact_not_floating_point(self):
        """0.1+0.2 is not 0.3 in binary floats; marks must not hinge on that."""
        question = self._with_key('0.3')

        self.assertEqual(
            self._score(question, {'value': '0.30'}).state, GradeState.CORRECT,
        )

    def test_unparseable_text_is_wrong_not_an_error(self):
        question = self._with_key('42')

        self.assertEqual(
            self._score(question, {'value': 'forty two'}).state, GradeState.INCORRECT,
        )


# ---------------------------------------------------------------------------
# Matching and ordering
# ---------------------------------------------------------------------------

class MatchingScoringTests(_EngineBase):
    def setUp(self):
        super().setUp()
        self.question = self._question(
            Question.Type.MATCHING, scoring_mode=Question.ScoringMode.PARTIAL,
        )
        self.p1, self.p2 = self._options(
            self.question,
            QuestionOption.Role.PROMPT,
            [('France', False, 'k1'), ('Japan', False, 'k2')],
        )
        self.m1, self.m2 = self._options(
            self.question,
            QuestionOption.Role.MATCH,
            [('Paris', False, 'k1'), ('Tokyo', False, 'k2')],
        )

    def test_all_pairs_right_scores_full(self):
        outcome = self._score(self.question, {
            'pairs': {str(self.p1.pk): self.m1.pk, str(self.p2.pk): self.m2.pk},
        })

        self.assertEqual(outcome.state, GradeState.CORRECT)
        self.assertEqual(outcome.awarded, MARKS)

    def test_one_pair_right_scores_half_under_partial_credit(self):
        outcome = self._score(self.question, {
            'pairs': {str(self.p1.pk): self.m1.pk, str(self.p2.pk): self.m1.pk},
        })

        self.assertEqual(outcome.state, GradeState.PARTIAL)
        self.assertEqual(outcome.awarded, Decimal('5.00'))

    def test_every_pair_wrong_scores_nothing(self):
        outcome = self._score(self.question, {
            'pairs': {str(self.p1.pk): self.m2.pk, str(self.p2.pk): self.m1.pk},
        })

        self.assertEqual(outcome.state, GradeState.INCORRECT)

    def test_two_prompts_sharing_one_answer_are_both_right(self):
        """Pairing is by match_key, so a repeated answer is legitimately correct."""
        question = self._question(Question.Type.MATCHING)
        p1, p2 = self._options(
            question, QuestionOption.Role.PROMPT,
            [('2+2', False, 'four'), ('3+1', False, 'four')],
        )
        (m1,) = self._options(
            question, QuestionOption.Role.MATCH, [('4', False, 'four')],
        )

        outcome = self._score(question, {
            'pairs': {str(p1.pk): m1.pk, str(p2.pk): m1.pk},
        })

        self.assertEqual(outcome.state, GradeState.CORRECT)


class OrderingScoringTests(_EngineBase):
    def setUp(self):
        super().setUp()
        self.question = self._question(
            Question.Type.ORDERING, scoring_mode=Question.ScoringMode.PARTIAL,
        )
        self.i1, self.i2, self.i3, self.i4 = self._options(
            self.question,
            QuestionOption.Role.SEQUENCE,
            [('first', False, ''), ('second', False, ''),
             ('third', False, ''), ('fourth', False, '')],
        )

    def test_correct_sequence_scores_full(self):
        outcome = self._score(self.question, {
            'order': [self.i1.pk, self.i2.pk, self.i3.pk, self.i4.pk],
        })

        self.assertEqual(outcome.state, GradeState.CORRECT)

    def test_credit_is_per_item_in_the_right_place(self):
        """Swapping the last two leaves two of four correctly placed."""
        outcome = self._score(self.question, {
            'order': [self.i1.pk, self.i2.pk, self.i4.pk, self.i3.pk],
        })

        self.assertEqual(outcome.state, GradeState.PARTIAL)
        self.assertEqual(outcome.awarded, Decimal('5.00'))

    def test_fully_reversed_scores_nothing(self):
        outcome = self._score(self.question, {
            'order': [self.i4.pk, self.i3.pk, self.i2.pk, self.i1.pk],
        })

        self.assertEqual(outcome.state, GradeState.INCORRECT)


# ---------------------------------------------------------------------------
# Manually graded and ungraded
# ---------------------------------------------------------------------------

class ManualAndUngradedTests(_EngineBase):
    def test_essay_is_flagged_for_a_human_and_scores_zero_for_now(self):
        question = self._question(Question.Type.ESSAY)

        outcome = self._score(question, {'text': 'A long answer.'})

        self.assertEqual(outcome.state, GradeState.PENDING_MANUAL)
        self.assertTrue(outcome.needs_manual)
        self.assertEqual(outcome.awarded, Decimal('0'))

    def test_an_unanswered_essay_is_unanswered_not_pending(self):
        question = self._question(Question.Type.ESSAY)

        outcome = self._score(question, {})

        self.assertEqual(outcome.state, GradeState.UNANSWERED)
        self.assertFalse(outcome.needs_manual)

    def test_a_survey_question_records_the_answer_and_awards_nothing(self):
        question = self._question(Question.Type.MCQ_SINGLE, is_graded=False)
        (choice,) = self._options(
            question, QuestionOption.Role.CHOICE, [('Agree', False, '')],
        )

        outcome = self._score(question, {'option_ids': [choice.pk]})

        self.assertEqual(outcome.state, GradeState.ANSWERED_UNGRADED)
        self.assertEqual(outcome.awarded, Decimal('0'))


# ---------------------------------------------------------------------------
# Response validation
# ---------------------------------------------------------------------------

class ResponseValidationTests(_EngineBase):
    def setUp(self):
        super().setUp()
        self.question = self._question(Question.Type.MCQ_SINGLE)
        self.a, self.b = self._options(
            self.question, QuestionOption.Role.CHOICE,
            [('a', True, ''), ('b', False, '')],
        )
        self.other = self._question(Question.Type.MCQ_SINGLE)
        (self.foreign,) = self._options(
            self.other, QuestionOption.Role.CHOICE, [('x', True, '')],
        )

    def _validate(self, question, response):
        question = Question.objects.prefetch_related('options').get(pk=question.pk)
        return validate_response(question, response)

    def test_an_option_from_another_question_is_rejected(self):
        """Otherwise a crafted payload could claim an option it was never shown."""
        with self.assertRaises(ResponseError):
            self._validate(self.question, {'option_ids': [self.foreign.pk]})

    def test_two_selections_on_a_choose_one_are_rejected(self):
        with self.assertRaises(ResponseError):
            self._validate(self.question, {'option_ids': [self.a.pk, self.b.pk]})

    def test_a_blank_response_is_always_allowed(self):
        """Clearing an answer is a legitimate action, not a validation failure."""
        self.assertEqual(self._validate(self.question, {}), {})
        self.assertEqual(self._validate(self.question, None), {})

    def test_non_integer_option_ids_are_rejected(self):
        with self.assertRaises(ResponseError):
            self._validate(self.question, {'option_ids': ['abc']})

    def test_ordering_cannot_list_the_same_item_twice(self):
        question = self._question(Question.Type.ORDERING)
        i1, i2 = self._options(
            question, QuestionOption.Role.SEQUENCE,
            [('one', False, ''), ('two', False, '')],
        )

        with self.assertRaises(ResponseError):
            self._validate(question, {'order': [i1.pk, i1.pk]})

        self.assertEqual(
            self._validate(question, {'order': [i2.pk, i1.pk]}),
            {'order': [i2.pk, i1.pk]},
        )


class ResponseTextTests(_EngineBase):
    def test_choice_answers_render_as_their_text(self):
        question = self._question(Question.Type.MCQ_MULTI)
        c1, c2, _ = self._options(
            question, QuestionOption.Role.CHOICE,
            [('Oxygen', True, ''), ('Carbon', True, ''), ('Helium', False, '')],
        )
        question = Question.objects.prefetch_related('options').get(pk=question.pk)

        text = response_to_text(question, {'option_ids': [c1.pk, c2.pk]})

        self.assertEqual(text, 'Oxygen, Carbon')

    def test_matching_answers_render_as_pairs(self):
        question = self._question(Question.Type.MATCHING)
        (prompt,) = self._options(
            question, QuestionOption.Role.PROMPT, [('France', False, 'k')],
        )
        (match,) = self._options(
            question, QuestionOption.Role.MATCH, [('Paris', False, 'k')],
        )
        question = Question.objects.prefetch_related('options').get(pk=question.pk)

        text = response_to_text(question, {'pairs': {str(prompt.pk): match.pk}})

        self.assertEqual(text, 'France -> Paris')


# ---------------------------------------------------------------------------
# Delivery
# ---------------------------------------------------------------------------

class DeliveryTests(_EngineBase):
    def test_a_taker_payload_never_contains_the_answer_key(self):
        question = self._question(Question.Type.MCQ_SINGLE)
        self._options(
            question, QuestionOption.Role.CHOICE,
            [('right', True, ''), ('wrong', False, '')],
        )
        question = Question.objects.prefetch_related('options').get(pk=question.pk)

        payload = serialize_question(question, include_key=False)

        self.assertNotIn('explanation', payload)
        for choice in payload['choices']:
            self.assertNotIn('is_correct', choice)

    def test_a_reviewer_payload_does_contain_it(self):
        question = self._question(Question.Type.MCQ_SINGLE, explanation='Because.')
        self._options(
            question, QuestionOption.Role.CHOICE,
            [('right', True, ''), ('wrong', False, '')],
        )
        question = Question.objects.prefetch_related('options').get(pk=question.pk)

        payload = serialize_question(question, include_key=True)

        self.assertEqual(payload['explanation'], 'Because.')
        self.assertTrue(payload['choices'][0]['is_correct'])

    def test_ordering_items_are_delivered_scrambled(self):
        """`order` is the answer, so author order must never be what is shown."""
        question = self._question(Question.Type.ORDERING)
        self._options(
            question, QuestionOption.Role.SEQUENCE,
            [(f'item {i}', False, '') for i in range(1, 9)],
        )
        question = (
            Question.objects.prefetch_related('options').get(pk=question.pk)
        )
        canonical = [
            o.pk for o in sorted(question.options.all(), key=lambda o: o.order)
        ]

        # Across several seeds at least one must differ from author order; all
        # eight items must always be present.
        deliveries = [
            [item['id'] for item in serialize_question(question, shuffle_seed=seed)['items']]
            for seed in range(6)
        ]
        for delivered in deliveries:
            self.assertEqual(sorted(delivered), sorted(canonical))
        self.assertTrue(any(delivered != canonical for delivered in deliveries))

    def test_a_pinned_option_stays_where_the_author_put_it(self):
        question = self._question(Question.Type.MCQ_SINGLE)
        self._options(
            question, QuestionOption.Role.CHOICE,
            [('a', False, ''), ('b', False, ''), ('c', True, '')],
        )
        last = question.options.order_by('-order').first()
        last.is_pinned = True
        last.text = 'None of the above'
        last.save(update_fields=['is_pinned', 'text'])
        question = Question.objects.prefetch_related('options').get(pk=question.pk)

        for seed in range(8):
            payload = serialize_question(
                question, shuffle_seed=seed, shuffle_options=True,
            )
            self.assertEqual(payload['choices'][-1]['text'], 'None of the above')


# ---------------------------------------------------------------------------
# End to end through the API
# ---------------------------------------------------------------------------

class TypedAnswerApiTests(APITestCase):
    """Answering a mixed-type paper over HTTP, and what the result says."""

    def setUp(self):
        self.school = factories.make_school()
        self.klass = factories.make_class(self.school)
        self.section = factories.make_section(self.school, self.klass)
        self.subject = factories.make_subject(self.school, self.klass)
        self.chapter = factories.make_chapter(self.subject)
        self.teacher = factories.make_user('teacher', self.school)
        self.student = factories.make_student(self.school, self.klass, self.section)

    def _question(self, question_type, **kwargs):
        defaults = {
            'school': self.school,
            'subject': self.subject,
            'chapter': self.chapter,
            'created_by': self.teacher,
            'question_type': question_type,
            'question_text': f'{question_type}?',
            'marks': Decimal('10'),
        }
        defaults.update(kwargs)
        return Question.objects.create(**defaults)

    def _start(self, questions):
        test = factories.make_test(
            self.school, self.subject, self.klass, self.teacher,
            questions=questions, passing_marks=Decimal('1'),
        )
        assignment = factories.make_assignment(test, self.klass, self.teacher)
        self.client.force_authenticate(self.student)
        response = self.client.post(
            '/api/v1/exam/sessions/start/', {'assignment_id': assignment.pk},
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return test, response.data

    def _save(self, session_id, question_id, response_payload):
        return self.client.post(
            f'/api/v1/exam/sessions/{session_id}/save-answer/',
            {'question_id': question_id, 'response': response_payload},
            format='json',
        )

    def test_a_multi_select_answer_round_trips_and_scores(self):
        question = self._question(
            Question.Type.MCQ_MULTI, scoring_mode=Question.ScoringMode.PARTIAL,
        )
        c1 = QuestionOption.objects.create(
            question=question, role='choice', order=1, text='r1', is_correct=True,
        )
        c2 = QuestionOption.objects.create(
            question=question, role='choice', order=2, text='r2', is_correct=True,
        )
        QuestionOption.objects.create(
            question=question, role='choice', order=3, text='w', is_correct=False,
        )

        test, session = self._start([question])
        saved = self._save(session['id'], question.pk, {'option_ids': [c1.pk, c2.pk]})
        self.assertEqual(saved.status_code, status.HTTP_200_OK, saved.data)

        submit = self.client.post(f'/api/v1/exam/sessions/{session["id"]}/submit/')
        self.assertEqual(submit.status_code, status.HTTP_200_OK, submit.data)

        result = Result.objects.get(session_id=session['id'])
        self.assertEqual(result.correct_count, 1)
        self.assertEqual(result.obtained_marks, Decimal('10.00'))

    def test_the_delivered_payload_carries_the_type_and_its_rows(self):
        question = self._question(Question.Type.MCQ_MULTI)
        QuestionOption.objects.create(
            question=question, role='choice', order=1, text='one', is_correct=True,
        )
        QuestionOption.objects.create(
            question=question, role='choice', order=2, text='two', is_correct=False,
        )

        _, session = self._start([question])

        payload = session['questions'][0]
        self.assertEqual(payload['question_type'], Question.Type.MCQ_MULTI)
        self.assertTrue(payload['multiple'])
        self.assertEqual(len(payload['choices']), 2)

    def test_an_option_from_another_question_is_rejected_with_400(self):
        mine = self._question(Question.Type.MCQ_SINGLE)
        QuestionOption.objects.create(
            question=mine, role='choice', order=1, text='mine', is_correct=True,
        )
        theirs = self._question(Question.Type.MCQ_SINGLE)
        foreign = QuestionOption.objects.create(
            question=theirs, role='choice', order=1, text='theirs', is_correct=True,
        )

        _, session = self._start([mine])
        response = self._save(session['id'], mine.pk, {'option_ids': [foreign.pk]})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_a_paper_with_an_essay_does_not_publish_itself(self):
        """show_result_immediately must not release a score that is still partial."""
        mcq = self._question(Question.Type.MCQ_SINGLE)
        correct = QuestionOption.objects.create(
            question=mcq, role='choice', order=1, text='right', is_correct=True,
        )
        essay = self._question(Question.Type.ESSAY)

        test, session = self._start([mcq, essay])
        test.show_result_immediately = True
        test.save(update_fields=['show_result_immediately'])

        self._save(session['id'], mcq.pk, {'option_ids': [correct.pk]})
        self._save(session['id'], essay.pk, {'text': 'My essay.'})
        self.client.post(f'/api/v1/exam/sessions/{session["id"]}/submit/')

        result = Result.objects.get(session_id=session['id'])
        self.assertEqual(result.pending_manual_count, 1)
        self.assertFalse(
            result.is_published,
            'A result awaiting manual marks was published automatically.',
        )

    def test_publishing_is_refused_while_marks_are_still_missing(self):
        essay = self._question(Question.Type.ESSAY)
        test, session = self._start([essay])
        self._save(session['id'], essay.pk, {'text': 'My essay.'})
        self.client.post(f'/api/v1/exam/sessions/{session["id"]}/submit/')
        result = Result.objects.get(session_id=session['id'])

        self.client.force_authenticate(self.teacher)
        response = self.client.post(
            f'/api/v1/results/{result.pk}/publish/', {'is_published': True}, format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.data)
        result.refresh_from_db()
        self.assertFalse(result.is_published)

    def test_entering_marks_clears_the_hold_and_allows_publishing(self):
        essay = self._question(Question.Type.ESSAY)
        test, session = self._start([essay])
        self._save(session['id'], essay.pk, {'text': 'My essay.'})
        self.client.post(f'/api/v1/exam/sessions/{session["id"]}/submit/')
        result = Result.objects.get(session_id=session['id'])

        self.client.force_authenticate(self.teacher)
        evaluated = self.client.post(
            f'/api/v1/exam/sessions/{session["id"]}/evaluate/',
            {'marks': [{'question_id': essay.pk, 'marks_awarded': '7'}]},
            format='json',
        )
        self.assertEqual(evaluated.status_code, status.HTTP_200_OK, evaluated.data)

        result.refresh_from_db()
        self.assertEqual(result.pending_manual_count, 0)
        self.assertEqual(result.obtained_marks, Decimal('7.00'))
        self.assertEqual(result.partial_count, 1)

        published = self.client.post(
            f'/api/v1/results/{result.pk}/publish/', {'is_published': True}, format='json',
        )
        self.assertEqual(published.status_code, status.HTTP_200_OK, published.data)

    def test_a_survey_question_is_excluded_from_the_total(self):
        """An ungraded question must not cap everyone below 100%."""
        graded = self._question(Question.Type.MCQ_SINGLE)
        right = QuestionOption.objects.create(
            question=graded, role='choice', order=1, text='right', is_correct=True,
        )
        survey = self._question(Question.Type.MCQ_SINGLE, is_graded=False)
        opinion = QuestionOption.objects.create(
            question=survey, role='choice', order=1, text='Agree', is_correct=False,
        )

        test, session = self._start([graded, survey])
        self._save(session['id'], graded.pk, {'option_ids': [right.pk]})
        self._save(session['id'], survey.pk, {'option_ids': [opinion.pk]})
        self.client.post(f'/api/v1/exam/sessions/{session["id"]}/submit/')

        result = Result.objects.get(session_id=session['id'])
        self.assertEqual(result.total_marks, Decimal('10.00'))
        self.assertEqual(result.percentage, Decimal('100.00'))

    def test_the_legacy_letter_payload_still_works(self):
        """An un-updated client posting selected_option must keep scoring."""
        question = factories.make_question(
            self.school, self.subject, self.chapter, correct_option='c',
        )

        test, session = self._start([question])
        response = self.client.post(
            f'/api/v1/exam/sessions/{session["id"]}/save-answer/',
            {'question_id': question.pk, 'selected_option': 'c'},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.client.post(f'/api/v1/exam/sessions/{session["id"]}/submit/')

        result = Result.objects.get(session_id=session['id'])
        self.assertEqual(result.correct_count, 1)

    def test_an_in_progress_session_survives_the_response_shape(self):
        """A blank row exists per delivered question, so nothing is 'not seen'."""
        question = factories.make_question(self.school, self.subject, self.chapter)

        _, session = self._start([question])

        answer = session['answers'][0]
        self.assertEqual(answer['response'], {})
        self.assertEqual(
            ExamSession.objects.get(pk=session['id']).status,
            ExamSession.Status.IN_PROGRESS,
        )
