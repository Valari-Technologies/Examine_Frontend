"""Copy the legacy four-column options into QuestionOption rows.

Every pre-existing question is a four-option single-answer MCQ, so each becomes
four ``choice`` rows at orders 1-4 (a, b, c, d) with ``is_correct`` set from
``correct_option``.

The legacy columns are deliberately left in place. They are what makes this
migration re-runnable and reversible, and they are the only copy of the data
until a later release drops them.

Orders 1-4 map to a-d positionally, and ``apps.exams.migrations.0004`` /
``apps.results.migrations.0004`` rely on that mapping to translate stored
answers. Change the order here and those two break.
"""
from django.db import migrations

LETTERS = ('a', 'b', 'c', 'd')


def backfill(apps, schema_editor):
    Question = apps.get_model('questions', 'Question')
    QuestionOption = apps.get_model('questions', 'QuestionOption')

    # Re-runnable: skip anything already carrying options.
    already_done = set(
        QuestionOption.objects.values_list('question_id', flat=True).distinct()
    )

    to_create = []
    for question in Question.objects.exclude(pk__in=already_done).iterator(chunk_size=500):
        for index, letter in enumerate(LETTERS, start=1):
            text = getattr(question, f'option_{letter}') or ''
            image = getattr(question, f'option_{letter}_image') or ''
            # A row with neither text nor image is not an option a student could
            # ever pick; carrying it over would just add an empty radio button.
            if not text and not image:
                continue
            to_create.append(
                QuestionOption(
                    question_id=question.pk,
                    role='choice',
                    order=index,
                    text=text,
                    image=image or None,
                    is_correct=(question.correct_option == letter),
                    match_key='',
                    is_pinned=False,
                )
            )
        if len(to_create) >= 2000:
            QuestionOption.objects.bulk_create(to_create, batch_size=1000)
            to_create = []

    if to_create:
        QuestionOption.objects.bulk_create(to_create, batch_size=1000)


def unbackfill(apps, schema_editor):
    """Remove only the rows this migration could have created.

    No QuestionOption existed before 0003, so every ``choice`` row with an empty
    ``match_key`` at orders 1-4 came from here.
    """
    QuestionOption = apps.get_model('questions', 'QuestionOption')
    QuestionOption.objects.filter(role='choice', order__in=(1, 2, 3, 4)).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('questions', '0003_questionanswerkey_questionoption_question_is_graded_and_more'),
    ]

    operations = [
        migrations.RunPython(backfill, unbackfill),
    ]
