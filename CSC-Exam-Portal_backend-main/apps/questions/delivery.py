"""Build the payload a question is delivered to a test taker as.

One builder, used by the exam screen, the teacher's preview, the printable paper
and (later) the public link flow. Keeping it in one place is what stops the
answer key leaking from whichever surface forgets to strip it: ``include_key``
is off by default, and the only way to get the key is to ask for it.

Shuffling is seeded from the caller's ``shuffle_seed`` (the session id), so it is
reproducible without being stored: a student who reloads mid-exam sees the order
they started with, and two students see different orders.
"""
from __future__ import annotations

import random
from decimal import Decimal

from .models import Question, QuestionOption


def _url(image) -> str | None:
    return image.url if image else None


def _option_payload(option: QuestionOption, include_key: bool) -> dict:
    data = {
        'id': option.pk,
        'text': option.text,
        'image': _url(option.image),
    }
    if include_key:
        data['is_correct'] = option.is_correct
        data['match_key'] = option.match_key
        data['is_pinned'] = option.is_pinned
    return data


def _by_role(question: Question, role: str) -> list[QuestionOption]:
    """Options of one role in author order, reading the prefetch cache."""
    return sorted(
        (o for o in question.options.all() if o.role == role),
        key=lambda o: o.order,
    )


def _shuffled(options: list[QuestionOption], rng: random.Random) -> list[QuestionOption]:
    """Shuffle, leaving pinned rows at their original index.

    A pinned row is how an author keeps "None of the above" last instead of
    having it turn up second.
    """
    movable = [o for o in options if not o.is_pinned]
    rng.shuffle(movable)
    stream = iter(movable)
    return [o if o.is_pinned else next(stream) for o in options]


def serialize_question(
    question: Question,
    *,
    marks: Decimal | float | None = None,
    order_number: int | None = None,
    shuffle_seed: str | int | None = None,
    shuffle_options: bool = False,
    include_key: bool = False,
) -> dict:
    """One question, shaped for whoever is about to answer or review it.

    ``marks`` is what the question is worth *on this test* (after any
    ``TestQuestion.marks_override``); pass it rather than letting the payload
    read ``question.marks``, which is only the bank's default.
    """
    rng = random.Random(f'{shuffle_seed}-{question.pk}')

    payload: dict = {
        'id': question.pk,
        'question_type': question.question_type,
        'question_text': question.question_text,
        'question_image': _url(question.question_image),
        'is_graded': question.is_graded,
        'scoring_mode': question.scoring_mode,
        'marks': float(marks if marks is not None else question.marks),
        'order_number': order_number,
    }

    if question.question_type in (
        Question.Type.MCQ_SINGLE, Question.Type.MCQ_MULTI, Question.Type.TRUE_FALSE,
    ):
        choices = _by_role(question, QuestionOption.Role.CHOICE)
        if shuffle_options:
            choices = _shuffled(choices, rng)
        payload['choices'] = [_option_payload(o, include_key) for o in choices]
        payload['multiple'] = question.question_type == Question.Type.MCQ_MULTI

    elif question.question_type == Question.Type.MATCHING:
        prompts = _by_role(question, QuestionOption.Role.PROMPT)
        matches = _by_role(question, QuestionOption.Role.MATCH)
        # The answer column is always shuffled, regardless of the test's
        # shuffle setting: authors enter pairs side by side, so delivering the
        # author's order would line every prompt up with its own answer.
        matches = _shuffled(matches, rng)
        payload['prompts'] = [_option_payload(o, include_key) for o in prompts]
        payload['matches'] = [_option_payload(o, include_key) for o in matches]

    elif question.question_type == Question.Type.ORDERING:
        items = _by_role(question, QuestionOption.Role.SEQUENCE)
        # `order` *is* the correct sequence, so items must always be presented
        # scrambled — delivering them in author order hands over the answer.
        payload['items'] = [
            _option_payload(o, include_key) for o in _shuffled(items, rng)
        ]

    elif question.question_type == Question.Type.NUMERIC:
        key = getattr(question, 'answer_key', None)
        if include_key and key is not None:
            payload['answer_key'] = {
                'value': str(key.numeric_value) if key.numeric_value is not None else None,
                'tolerance': str(key.numeric_tolerance),
            }

    elif question.question_type in (Question.Type.FILL_BLANK, Question.Type.SHORT_ANSWER):
        key = getattr(question, 'answer_key', None)
        if include_key and key is not None:
            payload['answer_key'] = {
                'accepted_values': list(key.accepted_values or []),
                'case_sensitive': key.case_sensitive,
                'match_mode': key.match_mode,
            }

    if question.is_manually_graded:
        key = getattr(question, 'answer_key', None)
        payload['rubric'] = key.rubric if (include_key and key) else ''

    if include_key:
        payload['explanation'] = question.explanation

    return payload


def delivery_queryset(queryset, prefix: str = ''):
    """Attach everything :func:`serialize_question` reads, in two extra queries.

    ``prefix`` names the path to the Question when the queryset is of something
    else — pass ``'question'`` for a ``TestQuestion`` queryset. Without it the
    option rows are fetched one query per question, which is the difference
    between 2 queries and 2 per question on a 50-question paper.
    """
    path = f'{prefix}__' if prefix else ''
    return queryset.select_related(f'{path}answer_key').prefetch_related(f'{path}options')
