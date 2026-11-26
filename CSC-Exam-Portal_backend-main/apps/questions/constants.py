"""Grading vocabulary shared across apps.

Deliberately import-free: ``apps.results.models`` needs ``GradeState`` for a
field's ``choices``, and importing ``apps.questions.scoring`` (which imports
models) from another app's models module would couple model loading to app
order. Constants live here; behaviour lives in ``apps.questions.scoring``.
"""


class GradeState:
    """How one answer came out. Mirrors the icon set a results grid shows.

    Stored on ``ResultDetail.grade_state``, so these strings are persisted data
    and part of the API contract.
    """

    CORRECT = 'correct'
    PARTIAL = 'partial'
    INCORRECT = 'incorrect'
    UNANSWERED = 'unanswered'
    #: Needs a human: short answer, essay, file upload.
    PENDING_MANUAL = 'pending_manual'
    #: Recorded but worth no marks (survey question).
    ANSWERED_UNGRADED = 'answered_ungraded'
    #: The student never received this question — a pool drew other questions,
    #: or it was added to the test after they sat it. Distinct from UNANSWERED,
    #: which means they saw it and left it blank.
    NOT_SEEN = 'not_seen'

    CHOICES = [
        (CORRECT, 'Correct'),
        (PARTIAL, 'Partially correct'),
        (INCORRECT, 'Incorrect'),
        (UNANSWERED, 'Unanswered'),
        (PENDING_MANUAL, 'Pending a manually entered grade'),
        (ANSWERED_UNGRADED, 'Answered (ungraded question)'),
        (NOT_SEEN, 'Not seen'),
    ]

    #: States that count as an attempt the student got wrong — the only ones
    #: negative marking may apply to.
    PENALISABLE = frozenset({INCORRECT})

    #: States that mean the student engaged with the question at all. Used for
    #: per-question analytics denominators.
    ATTEMPTED = frozenset({CORRECT, PARTIAL, INCORRECT, PENDING_MANUAL, ANSWERED_UNGRADED})
