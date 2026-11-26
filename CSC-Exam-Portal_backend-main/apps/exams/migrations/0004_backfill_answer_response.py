"""Translate stored `selected_option` letters into typed `response` payloads.

An in-flight exam session must survive the deploy: a student who has answered
six questions and gone to lunch comes back to a page that now reads
``response``, so every existing answer needs translating before that happens.

Relies on ``questions.0004`` having created choice options at orders 1-4 for
a, b, c, d.
"""
from django.db import migrations

LETTER_TO_ORDER = {'a': 1, 'b': 2, 'c': 3, 'd': 4}


def backfill(apps, schema_editor):
    ExamAnswer = apps.get_model('exams', 'ExamAnswer')
    QuestionOption = apps.get_model('questions', 'QuestionOption')

    answers = list(
        ExamAnswer.objects
        .exclude(selected_option__isnull=True)
        .exclude(selected_option='')
        .values('id', 'question_id', 'selected_option')
    )
    if not answers:
        return

    question_ids = {a['question_id'] for a in answers}

    # One query for every option involved, keyed by (question, order).
    option_map = {
        (o['question_id'], o['order']): (o['id'], o['text'])
        for o in QuestionOption.objects.filter(
            question_id__in=question_ids, role='choice',
        ).values('question_id', 'order', 'id', 'text')
    }

    to_update = []
    for answer in answers:
        order = LETTER_TO_ORDER.get(answer['selected_option'])
        if order is None:
            continue
        found = option_map.get((answer['question_id'], order))
        if found is None:
            # The letter points at an option that never existed. Leaving the
            # response blank is right: it is indistinguishable from unanswered,
            # and inventing an option id would mis-grade on re-score.
            continue
        option_id, text = found
        to_update.append(
            ExamAnswer(
                id=answer['id'],
                response={'option_ids': [option_id]},
                response_text=text or '',
            )
        )

    for start in range(0, len(to_update), 1000):
        ExamAnswer.objects.bulk_update(
            to_update[start:start + 1000], ['response', 'response_text'],
        )


def unbackfill(apps, schema_editor):
    """Clear the derived columns; `selected_option` is untouched and remains the key."""
    ExamAnswer = apps.get_model('exams', 'ExamAnswer')
    ExamAnswer.objects.update(response={}, response_text='')


class Migration(migrations.Migration):

    dependencies = [
        ('exams', '0003_examanswer_response_examanswer_response_text_and_more'),
        ('questions', '0004_backfill_question_options'),
    ]

    operations = [
        migrations.RunPython(backfill, unbackfill),
    ]
