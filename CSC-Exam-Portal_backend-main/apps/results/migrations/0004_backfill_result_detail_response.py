"""Translate historical per-question results into the typed response shape.

Fills ``response``, ``correct_response``, ``response_text``, ``grade_state`` and
``max_marks`` from the legacy letter columns, so that already-published results
keep rendering on the new review screens instead of showing every answer as
blank and every question as worth zero.

``grade_state`` is derived rather than guessed:

- no letter stored      -> ``unanswered``  (the student saw it, left it blank)
- ``is_correct`` true   -> ``correct``
- otherwise             -> ``incorrect``

``partial`` and ``not_seen`` never appear: neither was expressible before this
release, so no historical row can legitimately carry them.

Relies on ``questions.0004`` having created choice options at orders 1-4.
"""
from decimal import Decimal

from django.db import migrations

LETTER_TO_ORDER = {'a': 1, 'b': 2, 'c': 3, 'd': 4}


def backfill(apps, schema_editor):
    ResultDetail = apps.get_model('results', 'ResultDetail')
    QuestionOption = apps.get_model('questions', 'QuestionOption')
    Question = apps.get_model('questions', 'Question')
    TestQuestion = apps.get_model('tests', 'TestQuestion')

    details = list(
        ResultDetail.objects
        .values(
            'id', 'question_id', 'selected_option', 'correct_option',
            'is_correct', 'result__test_id',
        )
    )
    if not details:
        return

    question_ids = {d['question_id'] for d in details}

    option_map = {
        (o['question_id'], o['order']): (o['id'], o['text'])
        for o in QuestionOption.objects.filter(
            question_id__in=question_ids, role='choice',
        ).values('question_id', 'order', 'id', 'text')
    }
    base_marks = dict(
        Question.objects.filter(pk__in=question_ids).values_list('pk', 'marks')
    )
    # A test may override what a question is worth; that override is what the
    # student was actually graded against.
    overrides = {
        (tq['test_id'], tq['question_id']): tq['marks_override']
        for tq in TestQuestion.objects.filter(
            question_id__in=question_ids, marks_override__isnull=False,
        ).values('test_id', 'question_id', 'marks_override')
    }

    def option_payload(question_id, letter):
        order = LETTER_TO_ORDER.get(letter or '')
        if order is None:
            return {}, ''
        found = option_map.get((question_id, order))
        if found is None:
            return {}, ''
        option_id, text = found
        return {'option_ids': [option_id]}, (text or '')

    to_update = []
    for detail in details:
        question_id = detail['question_id']
        response, response_text = option_payload(question_id, detail['selected_option'])
        correct_response, _ = option_payload(question_id, detail['correct_option'])

        if not detail['selected_option']:
            grade_state = 'unanswered'
        elif detail['is_correct']:
            grade_state = 'correct'
        else:
            grade_state = 'incorrect'

        max_marks = overrides.get(
            (detail['result__test_id'], question_id),
            base_marks.get(question_id, Decimal('0')),
        )

        to_update.append(
            ResultDetail(
                id=detail['id'],
                response=response,
                correct_response=correct_response,
                response_text=response_text,
                grade_state=grade_state,
                pending_manual=False,
                max_marks=max_marks or Decimal('0'),
            )
        )

    fields = [
        'response', 'correct_response', 'response_text',
        'grade_state', 'pending_manual', 'max_marks',
    ]
    for start in range(0, len(to_update), 1000):
        ResultDetail.objects.bulk_update(to_update[start:start + 1000], fields)


def unbackfill(apps, schema_editor):
    """Clear the derived columns; the legacy letter columns remain authoritative."""
    ResultDetail = apps.get_model('results', 'ResultDetail')
    ResultDetail.objects.update(
        response={},
        correct_response={},
        response_text='',
        grade_state='incorrect',
        pending_manual=False,
        max_marks=Decimal('0'),
    )


class Migration(migrations.Migration):

    dependencies = [
        ('results', '0003_resultdetail_correct_response_and_more'),
        ('questions', '0004_backfill_question_options'),
        ('tests', '0001_initial'),
    ]

    operations = [
        migrations.RunPython(backfill, unbackfill),
    ]
