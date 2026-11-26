"""The scoring engine: one place that knows how every question type is graded.

Grading used to be four lines inlined in the exam-submit view — compare a single
character against ``Question.correct_option``. Every type beyond choose-one was
impossible to express, and the submit view, the teacher review payload and the
re-grade path would each have needed their own copy of the comparison.

So scoring lives here, behind two functions:

- :func:`score_response` — grade one stored response. Returns a
  :class:`ScoreResult`, never raises for bad data (an unparseable response is an
  incorrect answer, not a 500).
- :func:`validate_response` — check a response payload's *shape* before it is
  saved, so a malformed client payload is rejected at the edge with a 400.

Response payloads
-----------------
A response is a JSON object. One shape per family, and the shape is the contract
between the exam screen and the engine:

===================  ==========================================================
Type                 ``response``
===================  ==========================================================
``mcq_single``       ``{"option_ids": [12]}``
``mcq_multi``        ``{"option_ids": [12, 15]}``
``true_false``       ``{"option_ids": [12]}``
``fill_blank``       ``{"text": "Paris"}``
``short_answer``     ``{"text": "..."}``
``essay``            ``{"text": "..."}``
``numeric``          ``{"value": "3.14"}``  (string: Decimal, not float)
``matching``         ``{"pairs": {"<prompt_id>": "<match_id>"}}``
``ordering``         ``{"order": [14, 12, 13]}``
``file_upload``      ``{"file": "exams/uploads/x.pdf"}``
===================  ==========================================================

Option ids are real ``QuestionOption`` primary keys, so a response is
self-describing and survives the options being reordered. Numerics travel as
strings because JSON floats cannot represent 0.1 exactly and a tolerance
comparison on a binary float silently mis-grades edge cases.

Callers should ``prefetch_related('options')`` and ``select_related
('answer_key')``; every scorer reads through those relations.
"""
from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field
from decimal import Decimal, InvalidOperation
from typing import Callable

from .constants import GradeState
from .models import Question, QuestionOption

logger = logging.getLogger(__name__)

ZERO = Decimal('0')

__all__ = [
    'GradeState',
    'ScoreResult',
    'ResponseError',
    'score_response',
    'validate_response',
    'build_correct_response',
    'response_to_text',
    'is_blank',
]


@dataclass(frozen=True)
class ScoreResult:
    """The outcome of grading one response."""

    awarded: Decimal
    state: str
    #: True when a teacher still has to enter marks for this answer.
    needs_manual: bool = False
    #: The canonical correct answer, in the same shape as a response. Stored on
    #: the result row so a review screen can show the key even if the question
    #: is edited afterwards.
    correct_response: dict = field(default_factory=dict)

    @property
    def is_correct(self) -> bool:
        """Kept for the legacy ``ResultDetail.is_correct`` boolean."""
        return self.state == GradeState.CORRECT


class ResponseError(ValueError):
    """A response payload is the wrong shape for its question type."""


# ---------------------------------------------------------------------------
# Registry
# ---------------------------------------------------------------------------

Scorer = Callable[[Question, dict, Decimal], ScoreResult]
_SCORERS: dict[str, Scorer] = {}

Validator = Callable[[Question, dict], None]
_VALIDATORS: dict[str, Validator] = {}

KeyBuilder = Callable[[Question], dict]
_KEY_BUILDERS: dict[str, KeyBuilder] = {}


def scorer(*question_types: str) -> Callable[[Scorer], Scorer]:
    def decorate(fn: Scorer) -> Scorer:
        for question_type in question_types:
            _SCORERS[question_type] = fn
        return fn

    return decorate


def validator(*question_types: str) -> Callable[[Validator], Validator]:
    def decorate(fn: Validator) -> Validator:
        for question_type in question_types:
            _VALIDATORS[question_type] = fn
        return fn

    return decorate


def key_builder(*question_types: str) -> Callable[[KeyBuilder], KeyBuilder]:
    def decorate(fn: KeyBuilder) -> KeyBuilder:
        for question_type in question_types:
            _KEY_BUILDERS[question_type] = fn
        return fn

    return decorate


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------


def is_blank(response: dict | None) -> bool:
    """True when a response carries no answer at all.

    A row exists for every delivered question, so "blank" has to be judged on
    content rather than on the row's absence.
    """
    if not response or not isinstance(response, dict):
        return True
    if response.get('option_ids'):
        return False
    if (response.get('text') or '').strip():
        return False
    if response.get('value') not in (None, ''):
        return False
    if response.get('pairs'):
        return False
    if response.get('order'):
        return False
    if response.get('file'):
        return False
    return True


def score_response(
    question: Question,
    response: dict | None,
    max_marks: Decimal,
) -> ScoreResult:
    """Grade one response. Total-marks bookkeeping is the caller's job.

    Order matters: an ungraded question is recorded whatever it says, a blank
    answer is never penalised, and a manually graded type is never guessed at.
    """
    correct_response = build_correct_response(question)

    if not question.is_graded:
        state = (
            GradeState.ANSWERED_UNGRADED if not is_blank(response)
            else GradeState.UNANSWERED
        )
        return ScoreResult(ZERO, state, False, correct_response)

    if is_blank(response):
        # No penalty for leaving it blank — only a wrong attempt is penalised.
        return ScoreResult(ZERO, GradeState.UNANSWERED, False, correct_response)

    if question.is_manually_graded:
        return ScoreResult(ZERO, GradeState.PENDING_MANUAL, True, correct_response)

    fn = _SCORERS.get(question.question_type)
    if fn is None:
        # An unknown type must not silently score zero and move on: that would
        # quietly deflate a student's total. Flag it for a human instead.
        logger.error(
            'No scorer registered for question type %r (question %s); '
            'flagging for manual grading.',
            question.question_type, question.pk,
        )
        return ScoreResult(ZERO, GradeState.PENDING_MANUAL, True, correct_response)

    try:
        result = fn(question, response, max_marks)
    except Exception:
        # A malformed stored response is a wrong answer, not an outage. Submit
        # must never fail because one row holds junk.
        logger.exception(
            'Scoring failed for question %s; treating as incorrect.', question.pk,
        )
        return ScoreResult(
            _penalty(question), GradeState.INCORRECT, False, correct_response,
        )

    return ScoreResult(
        result.awarded, result.state, result.needs_manual, correct_response,
    )


def validate_response(question: Question, response: dict | None) -> dict:
    """Check a response's shape, returning the normalised payload.

    Raises :class:`ResponseError` with a human-readable message, which the
    serializer turns into a 400. A blank response is always allowed — that is
    how a student clears an answer.
    """
    if response is None:
        return {}
    if not isinstance(response, dict):
        raise ResponseError('A response must be a JSON object.')
    if is_blank(response):
        return {}

    fn = _VALIDATORS.get(question.question_type)
    if fn is None:
        raise ResponseError(
            f'Question type {question.question_type!r} cannot accept answers yet.'
        )
    fn(question, response)
    return response


def build_correct_response(question: Question) -> dict:
    """The canonical correct answer, shaped like a response.

    Returns ``{}`` for types with no machine-checkable key (essay, file upload).
    """
    fn = _KEY_BUILDERS.get(question.question_type)
    if fn is None:
        return {}
    try:
        return fn(question)
    except Exception:
        logger.exception('Could not build answer key for question %s', question.pk)
        return {}


def response_to_text(question: Question, response: dict | None) -> str:
    """Render a response as plain text, for result search, CSV export and PDFs.

    Every consumer that shows an answer outside the exam screen needs this, and
    each one inventing its own rendering is how a CSV ends up full of
    ``{'option_ids': [12]}``.
    """
    if is_blank(response):
        return ''
    response = response or {}

    if question.question_type in (
        Question.Type.MCQ_SINGLE, Question.Type.TRUE_FALSE, Question.Type.MCQ_MULTI,
    ):
        selected = _selected_ids(response)
        texts = [
            o.text for o in _options(question, QuestionOption.Role.CHOICE)
            if o.pk in selected
        ]
        return ', '.join(t for t in texts if t)

    if question.question_type == Question.Type.NUMERIC:
        return str(response.get('value', ''))

    if question.question_type == Question.Type.MATCHING:
        prompts = {o.pk: o for o in _options(question, QuestionOption.Role.PROMPT)}
        matches = {o.pk: o for o in _options(question, QuestionOption.Role.MATCH)}
        parts = []
        for raw_prompt, raw_match in (response.get('pairs') or {}).items():
            prompt = prompts.get(int(raw_prompt))
            match = matches.get(int(raw_match))
            if prompt and match:
                parts.append(f'{prompt.text} -> {match.text}')
        return '; '.join(parts)

    if question.question_type == Question.Type.ORDERING:
        items = {o.pk: o for o in _options(question, QuestionOption.Role.SEQUENCE)}
        return ' > '.join(
            items[pk].text for pk in (response.get('order') or []) if int(pk) in items
        )

    if question.question_type == Question.Type.FILE_UPLOAD:
        return str(response.get('file', ''))

    return str(response.get('text', ''))


def _penalty(question: Question) -> Decimal:
    """Marks awarded for a wrong attempt — negative when negative marking is on."""
    negative = question.negative_marks or ZERO
    return -Decimal(negative)


def _options(question: Question, role: str) -> list[QuestionOption]:
    """Options of one role, in display order, using the prefetch cache if present."""
    return sorted(
        (o for o in question.options.all() if o.role == role),
        key=lambda o: o.order,
    )


def _award(
    question: Question,
    max_marks: Decimal,
    correct_parts: int,
    total_parts: int,
) -> ScoreResult:
    """Shared outcome for the multi-part types (choose-many, matching, ordering).

    All-or-nothing gives full marks only for every part right. Partial credit
    gives a pro-rata share, which is never negative — a penalty applies to a
    wholly wrong answer, not to a partially right one, or a student would be
    better off leaving a half-known question blank.
    """
    if total_parts <= 0:
        return ScoreResult(ZERO, GradeState.INCORRECT)

    if correct_parts == total_parts:
        return ScoreResult(Decimal(max_marks), GradeState.CORRECT)

    if question.awards_partial_credit and correct_parts > 0:
        share = Decimal(correct_parts) / Decimal(total_parts)
        return ScoreResult(
            (Decimal(max_marks) * share).quantize(Decimal('0.01')),
            GradeState.PARTIAL,
        )

    return ScoreResult(_penalty(question), GradeState.INCORRECT)


# ---------------------------------------------------------------------------
# Choice-based types
# ---------------------------------------------------------------------------


def _selected_ids(response: dict) -> set[int]:
    return {int(i) for i in response.get('option_ids') or []}


@scorer(Question.Type.MCQ_SINGLE, Question.Type.TRUE_FALSE)
def _score_single_choice(question, response, max_marks) -> ScoreResult:
    selected = _selected_ids(response)
    correct = {o.pk for o in _options(question, QuestionOption.Role.CHOICE) if o.is_correct}

    # Exactly one selection is required; more than one is not a near miss.
    if len(selected) == 1 and selected <= correct:
        return ScoreResult(Decimal(max_marks), GradeState.CORRECT)
    return ScoreResult(_penalty(question), GradeState.INCORRECT)


@scorer(Question.Type.MCQ_MULTI)
def _score_multi_choice(question, response, max_marks) -> ScoreResult:
    selected = _selected_ids(response)
    choices = _options(question, QuestionOption.Role.CHOICE)
    correct = {o.pk for o in choices if o.is_correct}
    wrong = {o.pk for o in choices if not o.is_correct}

    if not correct:
        return ScoreResult(ZERO, GradeState.INCORRECT)

    hits = len(selected & correct)
    false_positives = len(selected & wrong)

    if hits == len(correct) and false_positives == 0:
        return ScoreResult(Decimal(max_marks), GradeState.CORRECT)

    # Each wrong tick cancels a right one, so ticking everything scores nothing
    # rather than scoring full marks.
    net = max(hits - false_positives, 0)
    return _award(question, max_marks, net, len(correct))


@validator(Question.Type.MCQ_SINGLE, Question.Type.TRUE_FALSE, Question.Type.MCQ_MULTI)
def _validate_choice(question, response) -> None:
    raw = response.get('option_ids')
    if not isinstance(raw, list):
        raise ResponseError('option_ids must be a list of option ids.')
    try:
        selected = {int(i) for i in raw}
    except (TypeError, ValueError):
        raise ResponseError('option_ids must contain integers.')

    if question.question_type != Question.Type.MCQ_MULTI and len(selected) > 1:
        raise ResponseError('This question accepts only one option.')

    valid = {o.pk for o in _options(question, QuestionOption.Role.CHOICE)}
    unknown = selected - valid
    if unknown:
        raise ResponseError(f'Options {sorted(unknown)} do not belong to this question.')


@key_builder(Question.Type.MCQ_SINGLE, Question.Type.TRUE_FALSE, Question.Type.MCQ_MULTI)
def _key_choice(question) -> dict:
    return {
        'option_ids': [
            o.pk for o in _options(question, QuestionOption.Role.CHOICE) if o.is_correct
        ],
    }


# ---------------------------------------------------------------------------
# Typed-answer types
# ---------------------------------------------------------------------------


def _normalise(value: str, key) -> str:
    if key.trim_whitespace:
        value = value.strip()
    if not key.case_sensitive:
        value = value.casefold()
    return value


@scorer(Question.Type.FILL_BLANK)
def _score_fill_blank(question, response, max_marks) -> ScoreResult:
    key = getattr(question, 'answer_key', None)
    if key is None or not key.accepted_values:
        logger.error('Fill-blank question %s has no answer key.', question.pk)
        return ScoreResult(ZERO, GradeState.PENDING_MANUAL, True)

    given_raw = str(response.get('text') or '')
    given = _normalise(given_raw, key)

    for accepted in key.accepted_values:
        accepted_str = str(accepted)
        if key.match_mode == key.MatchMode.REGEX:
            flags = 0 if key.case_sensitive else re.IGNORECASE
            try:
                if re.fullmatch(accepted_str, given_raw.strip(), flags):
                    return ScoreResult(Decimal(max_marks), GradeState.CORRECT)
            except re.error:
                logger.error(
                    'Invalid regex %r on question %s', accepted_str, question.pk,
                )
                continue
        else:
            candidate = _normalise(accepted_str, key)
            if key.match_mode == key.MatchMode.CONTAINS:
                if candidate and candidate in given:
                    return ScoreResult(Decimal(max_marks), GradeState.CORRECT)
            elif given == candidate:
                return ScoreResult(Decimal(max_marks), GradeState.CORRECT)

    return ScoreResult(_penalty(question), GradeState.INCORRECT)


@scorer(Question.Type.NUMERIC)
def _score_numeric(question, response, max_marks) -> ScoreResult:
    key = getattr(question, 'answer_key', None)
    if key is None or key.numeric_value is None:
        logger.error('Numeric question %s has no answer key.', question.pk)
        return ScoreResult(ZERO, GradeState.PENDING_MANUAL, True)

    try:
        given = Decimal(str(response.get('value')).strip())
    except (InvalidOperation, AttributeError, TypeError):
        return ScoreResult(_penalty(question), GradeState.INCORRECT)

    tolerance = key.numeric_tolerance or ZERO
    if abs(given - key.numeric_value) <= tolerance:
        return ScoreResult(Decimal(max_marks), GradeState.CORRECT)
    return ScoreResult(_penalty(question), GradeState.INCORRECT)


@validator(Question.Type.FILL_BLANK, Question.Type.SHORT_ANSWER, Question.Type.ESSAY)
def _validate_text(question, response) -> None:
    if not isinstance(response.get('text'), str):
        raise ResponseError('text must be a string.')


@validator(Question.Type.NUMERIC)
def _validate_numeric(question, response) -> None:
    raw = response.get('value')
    if isinstance(raw, bool) or raw is None:
        raise ResponseError('value must be a number.')
    try:
        Decimal(str(raw).strip())
    except (InvalidOperation, AttributeError):
        raise ResponseError(f'{raw!r} is not a number.')


@validator(Question.Type.FILE_UPLOAD)
def _validate_file(question, response) -> None:
    if not isinstance(response.get('file'), str):
        raise ResponseError('file must be a stored file path.')


@key_builder(Question.Type.FILL_BLANK)
def _key_fill_blank(question) -> dict:
    key = getattr(question, 'answer_key', None)
    return {'accepted_values': list(key.accepted_values)} if key else {}


@key_builder(Question.Type.NUMERIC)
def _key_numeric(question) -> dict:
    key = getattr(question, 'answer_key', None)
    if key is None or key.numeric_value is None:
        return {}
    return {
        'value': str(key.numeric_value),
        'tolerance': str(key.numeric_tolerance or ZERO),
    }


# ---------------------------------------------------------------------------
# Matching and ordering
# ---------------------------------------------------------------------------


@scorer(Question.Type.MATCHING)
def _score_matching(question, response, max_marks) -> ScoreResult:
    prompts = _options(question, QuestionOption.Role.PROMPT)
    matches = {o.pk: o for o in _options(question, QuestionOption.Role.MATCH)}
    pairs = response.get('pairs') or {}

    correct_parts = 0
    for prompt in prompts:
        chosen_id = pairs.get(str(prompt.pk), pairs.get(prompt.pk))
        if chosen_id is None:
            continue
        chosen = matches.get(int(chosen_id))
        # Pairing is by match_key, so two answer rows with the same key are
        # both right — see QuestionOption's docstring.
        if chosen is not None and chosen.match_key and chosen.match_key == prompt.match_key:
            correct_parts += 1

    return _award(question, max_marks, correct_parts, len(prompts))


@scorer(Question.Type.ORDERING)
def _score_ordering(question, response, max_marks) -> ScoreResult:
    items = _options(question, QuestionOption.Role.SEQUENCE)
    correct_sequence = [o.pk for o in items]
    given = [int(i) for i in response.get('order') or []]

    # Credit is per item in its correct position, so one misplaced item does not
    # cascade into every later position being counted wrong.
    correct_parts = sum(
        1 for index, pk in enumerate(given)
        if index < len(correct_sequence) and correct_sequence[index] == pk
    )
    return _award(question, max_marks, correct_parts, len(correct_sequence))


@validator(Question.Type.MATCHING)
def _validate_matching(question, response) -> None:
    pairs = response.get('pairs')
    if not isinstance(pairs, dict):
        raise ResponseError('pairs must be an object of prompt id -> match id.')

    prompt_ids = {o.pk for o in _options(question, QuestionOption.Role.PROMPT)}
    match_ids = {o.pk for o in _options(question, QuestionOption.Role.MATCH)}
    for raw_prompt, raw_match in pairs.items():
        try:
            prompt_id, match_id = int(raw_prompt), int(raw_match)
        except (TypeError, ValueError):
            raise ResponseError('pairs keys and values must be option ids.')
        if prompt_id not in prompt_ids:
            raise ResponseError(f'Prompt {prompt_id} does not belong to this question.')
        if match_id not in match_ids:
            raise ResponseError(f'Match {match_id} does not belong to this question.')


@validator(Question.Type.ORDERING)
def _validate_ordering(question, response) -> None:
    raw = response.get('order')
    if not isinstance(raw, list):
        raise ResponseError('order must be a list of option ids.')
    try:
        given = [int(i) for i in raw]
    except (TypeError, ValueError):
        raise ResponseError('order must contain integers.')

    valid = {o.pk for o in _options(question, QuestionOption.Role.SEQUENCE)}
    unknown = set(given) - valid
    if unknown:
        raise ResponseError(f'Items {sorted(unknown)} do not belong to this question.')
    if len(set(given)) != len(given):
        raise ResponseError('order cannot list the same item twice.')


@key_builder(Question.Type.MATCHING)
def _key_matching(question) -> dict:
    prompts = _options(question, QuestionOption.Role.PROMPT)
    matches = _options(question, QuestionOption.Role.MATCH)
    by_key: dict[str, int] = {}
    for match in matches:
        by_key.setdefault(match.match_key, match.pk)
    return {
        'pairs': {
            str(p.pk): by_key[p.match_key]
            for p in prompts
            if p.match_key in by_key
        },
    }


@key_builder(Question.Type.ORDERING)
def _key_ordering(question) -> dict:
    return {'order': [o.pk for o in _options(question, QuestionOption.Role.SEQUENCE)]}
