"""Serializers for the Question Bank module.

Four serializers:
- QuestionListSerializer: compact list view with nested subject/chapter {id, name}.
- QuestionDetailSerializer: full detail view with denormalised names.
- QuestionWriteSerializer: create/update with cross-FK validation.
- QuestionBulkImportSerializer: bulk import from CSV/Excel files.
"""
from __future__ import annotations

import logging
import re
from decimal import Decimal, InvalidOperation

from django.db import transaction
from rest_framework import serializers

from apps.academics.models import Chapter, Subject
from apps.schools.models import School

from .bulk_import import parse_questions_file, validate_required_columns
from .models import Question, QuestionAnswerKey, QuestionOption

logger = logging.getLogger(__name__)


class QuestionOptionSerializer(serializers.ModelSerializer):
    """One option row, nested under a question for both read and write.

    ``id`` is writable on update so the client can send back the rows it was
    given: an option a student has already answered keeps its primary key, and
    therefore keeps every stored response pointing at the right answer.
    """

    id = serializers.IntegerField(required=False)

    class Meta:
        model = QuestionOption
        fields = ('id', 'role', 'order', 'text', 'image', 'is_correct', 'match_key', 'is_pinned')

    def validate(self, attrs: dict) -> dict:
        if not (attrs.get('text') or '').strip() and not attrs.get('image'):
            raise serializers.ValidationError('An option needs either text or an image.')
        return attrs


class QuestionAnswerKeySerializer(serializers.ModelSerializer):
    class Meta:
        model = QuestionAnswerKey
        fields = (
            'accepted_values',
            'case_sensitive',
            'trim_whitespace',
            'match_mode',
            'numeric_value',
            'numeric_tolerance',
            'rubric',
        )

    def validate_accepted_values(self, value):
        if not isinstance(value, list):
            raise serializers.ValidationError('accepted_values must be a list of strings.')
        cleaned = [str(v).strip() for v in value if str(v).strip()]
        return cleaned

    def validate(self, attrs: dict) -> dict:
        tolerance = attrs.get('numeric_tolerance')
        if tolerance is not None and tolerance < 0:
            raise serializers.ValidationError(
                {'numeric_tolerance': 'Tolerance cannot be negative.'}
            )
        if attrs.get('match_mode') == QuestionAnswerKey.MatchMode.REGEX:
            for pattern in attrs.get('accepted_values') or []:
                try:
                    re.compile(pattern)
                except re.error as exc:
                    raise serializers.ValidationError(
                        {'accepted_values': f'Invalid regular expression {pattern!r}: {exc}'}
                    )
        return attrs


class QuestionListSerializer(serializers.ModelSerializer):
    """Compact representation for paginated list views."""

    subject = serializers.SerializerMethodField()
    chapter = serializers.SerializerMethodField()
    question_text = serializers.SerializerMethodField()
    question_type_display = serializers.CharField(
        source='get_question_type_display', read_only=True,
    )
    option_count = serializers.SerializerMethodField()

    class Meta:
        model = Question
        fields = (
            'id',
            'school',
            'subject',
            'chapter',
            'lesson',
            'question_type',
            'question_type_display',
            'question_text',
            'difficulty',
            'marks',
            'is_graded',
            'option_count',
            # Deprecated: only ever set for legacy four-option questions.
            'correct_option',
            'is_active',
            'created_at',
        )

    def get_subject(self, obj: Question) -> dict[str, int | str]:
        return {'id': obj.subject_id, 'name': obj.subject.name}

    def get_chapter(self, obj: Question) -> dict[str, int | str]:
        return {'id': obj.chapter_id, 'name': obj.chapter.name}

    def get_question_text(self, obj: Question) -> str:
        text = obj.question_text
        if len(text) > 100:
            return text[:100] + '…'
        return text

    def get_option_count(self, obj: Question) -> int:
        """How many rows this question offers.

        Reads the prefetch cache when the view prefetched ``options``; the
        list view does, so this costs no extra query per row.
        """
        return len(obj.options.all())


class QuestionDetailSerializer(serializers.ModelSerializer):
    """Full detail view — all fields plus denormalised names."""

    subject_name = serializers.CharField(source='subject.name', read_only=True)
    chapter_name = serializers.CharField(source='chapter.name', read_only=True)
    created_by_name = serializers.SerializerMethodField()
    question_type_display = serializers.CharField(
        source='get_question_type_display', read_only=True,
    )
    options = QuestionOptionSerializer(many=True, read_only=True)
    answer_key = QuestionAnswerKeySerializer(read_only=True)

    class Meta:
        model = Question
        fields = (
            'id',
            'school',
            'subject',
            'subject_name',
            'chapter',
            'chapter_name',
            'lesson',
            'created_by',
            'created_by_name',
            'question_type',
            'question_type_display',
            'is_graded',
            'scoring_mode',
            'question_text',
            'question_image',
            'options',
            'answer_key',
            # -- Deprecated four-option mirror. Read `options`. --
            'option_a',
            'option_b',
            'option_c',
            'option_d',
            'option_a_image',
            'option_b_image',
            'option_c_image',
            'option_d_image',
            'correct_option',
            'explanation',
            'difficulty',
            'marks',
            'negative_marks',
            'is_active',
            'created_at',
            'updated_at',
        )

    def get_created_by_name(self, obj: Question) -> str | None:
        if obj.created_by:
            return obj.created_by.full_name
        return None


class QuestionWriteSerializer(serializers.ModelSerializer):
    """Create / update a question of any type.

    Two input styles are accepted:

    - **Typed** — ``question_type`` plus a nested ``options`` list and/or
      ``answer_key``. This is the only way to create anything other than a
      four-option MCQ.
    - **Legacy** — ``option_a`` .. ``option_d`` with ``correct_option``. Still
      honoured so existing clients and the bulk importer keep working; the
      options are synthesised into ``QuestionOption`` rows on save.

    Whichever style is used, the legacy columns are kept in step with the
    option rows (see :meth:`_sync_legacy_columns`) so nothing still reading them
    goes stale during the transition.
    """

    options = QuestionOptionSerializer(many=True, required=False)
    answer_key = QuestionAnswerKeySerializer(required=False, allow_null=True)

    class Meta:
        model = Question
        fields = (
            'subject',
            'chapter',
            'lesson',
            'question_type',
            'is_graded',
            'scoring_mode',
            'question_text',
            'question_image',
            'options',
            'answer_key',
            # -- Legacy input, see the class docstring. --
            'option_a',
            'option_b',
            'option_c',
            'option_d',
            'option_a_image',
            'option_b_image',
            'option_c_image',
            'option_d_image',
            'correct_option',
            'explanation',
            'difficulty',
            'marks',
            'negative_marks',
            'is_active',
        )

    def validate_correct_option(self, value: str) -> str:
        if value and value not in ('a', 'b', 'c', 'd'):
            raise serializers.ValidationError('correct_option must be one of: a, b, c, d.')
        return value

    # -- Type-specific shape rules -----------------------------------------
    #
    # Each rule exists because the scoring engine cannot grade the question
    # without it: a choose-one with no correct option, or a numeric with no
    # target value, would be delivered to students and then score every one of
    # them zero. Catching it here is the difference between a 400 to the author
    # and a silently broken exam.

    def _resolved_type(self, attrs: dict) -> str:
        if 'question_type' in attrs:
            return attrs['question_type']
        if self.instance:
            return self.instance.question_type
        return Question.Type.MCQ_SINGLE

    def _validate_shape(self, question_type: str, options: list[dict] | None, key: dict | None) -> None:
        by_role: dict[str, list[dict]] = {}
        for option in options or []:
            by_role.setdefault(option.get('role', QuestionOption.Role.CHOICE), []).append(option)

        choices = by_role.get(QuestionOption.Role.CHOICE, [])
        prompts = by_role.get(QuestionOption.Role.PROMPT, [])
        matches = by_role.get(QuestionOption.Role.MATCH, [])
        sequence = by_role.get(QuestionOption.Role.SEQUENCE, [])
        correct = [o for o in choices if o.get('is_correct')]

        if question_type in (Question.Type.MCQ_SINGLE, Question.Type.TRUE_FALSE):
            if len(choices) < 2:
                raise serializers.ValidationError(
                    {'options': 'This question needs at least two choices.'}
                )
            if len(correct) != 1:
                raise serializers.ValidationError(
                    {'options': 'Exactly one choice must be marked correct.'}
                )

        elif question_type == Question.Type.MCQ_MULTI:
            if len(choices) < 2:
                raise serializers.ValidationError(
                    {'options': 'This question needs at least two choices.'}
                )
            if not correct:
                raise serializers.ValidationError(
                    {'options': 'At least one choice must be marked correct.'}
                )

        elif question_type == Question.Type.MATCHING:
            if not prompts or not matches:
                raise serializers.ValidationError(
                    {'options': 'A matching question needs both prompts and answers.'}
                )
            match_keys = {(o.get('match_key') or '').strip() for o in matches}
            match_keys.discard('')
            if not match_keys:
                raise serializers.ValidationError(
                    {'options': 'Every matching answer needs a match_key.'}
                )
            for prompt in prompts:
                prompt_key = (prompt.get('match_key') or '').strip()
                if prompt_key not in match_keys:
                    raise serializers.ValidationError({
                        'options': (
                            f'Prompt {prompt.get("text", "")!r} points at match_key '
                            f'{prompt_key!r}, which no answer row defines.'
                        ),
                    })

        elif question_type == Question.Type.ORDERING:
            if len(sequence) < 2:
                raise serializers.ValidationError(
                    {'options': 'An ordering question needs at least two items.'}
                )

        elif question_type == Question.Type.FILL_BLANK:
            if not (key or {}).get('accepted_values'):
                raise serializers.ValidationError(
                    {'answer_key': 'Give at least one accepted answer.'}
                )

        elif question_type == Question.Type.NUMERIC:
            if (key or {}).get('numeric_value') is None:
                raise serializers.ValidationError(
                    {'answer_key': 'Give the numeric value this answer is checked against.'}
                )

    @staticmethod
    def _options_from_legacy(attrs: dict, instance: Question | None) -> list[dict]:
        """Build choice rows from option_a..option_d / correct_option."""

        def value(field: str):
            if field in attrs:
                return attrs[field]
            return getattr(instance, field, None) if instance else None

        correct = (value('correct_option') or '').strip().lower()
        rows = []
        for index, letter in enumerate(('a', 'b', 'c', 'd'), start=1):
            text = (value(f'option_{letter}') or '').strip()
            image = value(f'option_{letter}_image')
            if not text and not image:
                continue
            rows.append({
                'role': QuestionOption.Role.CHOICE,
                'order': index,
                'text': text,
                'image': image,
                'is_correct': letter == correct,
                'match_key': '',
                'is_pinned': False,
            })
        return rows

    def validate(self, attrs: dict) -> dict:
        subject = attrs.get('subject') or (self.instance.subject if self.instance else None)
        chapter = attrs.get('chapter') or (self.instance.chapter if self.instance else None)

        if subject is None:
            raise serializers.ValidationError({'subject': 'Subject is required.'})
        if chapter is None:
            raise serializers.ValidationError({'chapter': 'Chapter is required.'})

        # Chapter must belong to the selected subject
        if chapter.subject_id != subject.id:
            raise serializers.ValidationError(
                {'chapter': 'Chapter does not belong to the selected subject.'}
            )

        # Lesson validation
        lesson = attrs.get('lesson') or (self.instance.lesson if self.instance else '')
        if lesson:
            valid_lessons = chapter.lessons or []
            if lesson not in valid_lessons:
                raise serializers.ValidationError(
                    {'lesson': f"Lesson '{lesson}' is not one of the defined lessons for chapter '{chapter.name}'."}
                )

        # School-scope validation
        request = self.context.get('request')
        if request:
            if request.user.role == 'csc_admin':
                # CSC Admin must provide a school, and it must match the subject's school
                school_id = request.data.get('school')
                if school_id is not None and int(school_id) != subject.school_id:
                    raise serializers.ValidationError(
                        {'school': 'School does not match the subject\'s school.'}
                    )
            else:
                user_school_id = request.user.school_id
                if subject.school_id != user_school_id:
                    raise serializers.ValidationError(
                        {'subject': 'Subject belongs to a different school.'}
                    )

        # -- Type/shape consistency --
        question_type = self._resolved_type(attrs)
        options = attrs.get('options')
        answer_key = attrs.get('answer_key')

        if options is None and question_type in Question.OPTION_BASED_TYPES:
            # No typed options were sent. Fall back to the legacy four columns
            # when they carry anything, otherwise keep whatever the question
            # already has (a PATCH that touches only `marks` must not wipe the
            # options).
            legacy = self._options_from_legacy(attrs, self.instance)
            if legacy:
                options = legacy
                attrs['options'] = legacy
            elif self.instance is not None:
                options = [
                    {
                        'role': o.role,
                        'order': o.order,
                        'text': o.text,
                        'image': o.image,
                        'is_correct': o.is_correct,
                        'match_key': o.match_key,
                        'is_pinned': o.is_pinned,
                    }
                    for o in self.instance.options.all()
                ]

        if answer_key is None and self.instance is not None:
            existing = getattr(self.instance, 'answer_key', None)
            if existing is not None:
                answer_key = {
                    'accepted_values': existing.accepted_values,
                    'numeric_value': existing.numeric_value,
                }

        self._validate_shape(question_type, options, answer_key)

        # Duplicate (role, order) pairs would break the uniqueness constraint
        # at insert time with a 500; reject them as a 400 instead.
        seen: set[tuple[str, int]] = set()
        for option in attrs.get('options') or []:
            pair = (option.get('role', QuestionOption.Role.CHOICE), option.get('order'))
            if pair in seen:
                raise serializers.ValidationError(
                    {'options': f'Two {pair[0]} rows both claim position {pair[1]}.'}
                )
            seen.add(pair)

        return attrs

    # -- Persistence -------------------------------------------------------

    @transaction.atomic
    def create(self, validated_data: dict) -> Question:
        options = validated_data.pop('options', None)
        answer_key = validated_data.pop('answer_key', None)

        question = super().create(validated_data)
        self._write_options(question, options)
        self._write_answer_key(question, answer_key)
        self._sync_legacy_columns(question)
        return question

    @transaction.atomic
    def update(self, instance: Question, validated_data: dict) -> Question:
        options = validated_data.pop('options', None)
        answer_key = validated_data.pop('answer_key', None)

        question = super().update(instance, validated_data)
        if options is not None:
            self._write_options(question, options)
        if 'answer_key' in self.initial_data:
            self._write_answer_key(question, answer_key)
        self._sync_legacy_columns(question)
        return question

    @staticmethod
    def _write_options(question: Question, options: list[dict] | None) -> None:
        """Replace the question's option rows.

        Rows the client sent back with an ``id`` are updated in place so that
        responses already stored against them stay valid; rows it dropped are
        deleted. Replacing everything unconditionally would renumber the
        primary keys and orphan every answer already given to this question.
        """
        if options is None:
            return

        incoming_ids = {o['id'] for o in options if o.get('id')}
        question.options.exclude(pk__in=incoming_ids).delete()

        for payload in options:
            option_id = payload.pop('id', None)
            payload.setdefault('role', QuestionOption.Role.CHOICE)
            if option_id:
                question.options.filter(pk=option_id).update(**payload)
            else:
                QuestionOption.objects.create(question=question, **payload)

    @staticmethod
    def _write_answer_key(question: Question, answer_key: dict | None) -> None:
        if answer_key is None:
            QuestionAnswerKey.objects.filter(question=question).delete()
            return
        QuestionAnswerKey.objects.update_or_create(
            question=question, defaults=answer_key,
        )

    @staticmethod
    def _sync_legacy_columns(question: Question) -> None:
        """Mirror the first four choices back into option_a..option_d.

        Keeps the deprecated columns truthful for the code still reading them
        (admin lists, the results CSV, the report-card PDF) until they are
        dropped. A question with no choices — an essay, say — clears them
        rather than leaving a previous type's options behind.
        """
        choices = sorted(
            (o for o in question.options.all() if o.role == QuestionOption.Role.CHOICE),
            key=lambda o: o.order,
        )[:4]

        updates: dict[str, object] = {
            'option_a': '', 'option_b': '', 'option_c': '', 'option_d': '',
            'correct_option': '',
        }
        for index, option in enumerate(choices):
            letter = ('a', 'b', 'c', 'd')[index]
            updates[f'option_{letter}'] = (option.text or '')[:500]
            if option.is_correct and not updates['correct_option']:
                updates['correct_option'] = letter

        Question.objects.filter(pk=question.pk).update(**updates)
        for field, value in updates.items():
            setattr(question, field, value)


class QuestionBulkDeleteSerializer(serializers.Serializer):
    """Validate the ``ids`` payload for the bulk-delete action.

    Only shape is checked here; ownership is enforced in the view by filtering the
    ids through the school-scoped queryset.
    """

    ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=False,
        max_length=500,
    )

    def validate_ids(self, value: list[int]) -> list[int]:
        return list(dict.fromkeys(value))  # de-duplicate, preserve order


class QuestionBulkImportSerializer(serializers.Serializer):
    """Bulk import questions from a CSV or Excel file.

    Accepts a ``file`` and optional ``school`` (required for CSC Admin).
    Parses rows, validates each one, and creates Question objects.
    Returns an import summary.
    """

    file = serializers.FileField()
    school = serializers.PrimaryKeyRelatedField(
        queryset=School.objects.all(), required=False,
    )

    def validate_file(self, value):
        name_lower = value.name.lower()
        accepted = ('.csv', '.xlsx', '.xls', '.json', '.txt', '.docx')
        if not name_lower.endswith(accepted):
            raise serializers.ValidationError(
                f'Unsupported file format. Accepted: {", ".join(accepted)}.'
            )
        if value.size > 10 * 1024 * 1024:
            raise serializers.ValidationError('File too large (max 10 MB).')
        return value

    def validate(self, attrs: dict) -> dict:
        request = self.context.get('request')
        if request and request.user.role == 'csc_admin' and not attrs.get('school'):
            raise serializers.ValidationError(
                {'school': 'CSC Admin must specify a school for bulk import.'}
            )
        return attrs

    def create(self, validated_data: dict) -> dict:
        request = self.context['request']
        user = request.user
        file_obj = validated_data['file']

        # Determine school
        if user.role == 'csc_admin':
            school = validated_data['school']
        else:
            school = user.school

        # Parse the file
        try:
            rows = parse_questions_file(file_obj)
        except ValueError as exc:
            return {
                'total': 0,
                'success': 0,
                'fail': 0,
                'errors': [{'row': 0, 'error': str(exc)}],
            }

        if not rows:
            return {'total': 0, 'success': 0, 'fail': 0, 'errors': []}

        # Validate required columns are present
        first_row_keys = set(rows[0].keys())
        missing = validate_required_columns(first_row_keys)
        if missing:
            return {
                'total': len(rows),
                'success': 0,
                'fail': len(rows),
                'errors': [{'row': 0, 'error': f'Missing columns: {", ".join(sorted(missing))}'}],
            }

        # Prefetch subjects and chapters to avoid N+1 queries.
        # Cache of Subject.code.lower() -> Subject
        subjects_cache = {
            s.code.lower(): s
            for s in Subject.objects.filter(school=school, is_active=True)
            if s.code
        }

        # Cache of subject_id -> list of chapters for name matching,
        # and subject_id -> dict of pk -> chapter for ID matching.
        chapters_by_subject_name = {}  # subject_id -> {name.lower(): list[Chapter]}
        chapters_by_subject_id = {}    # subject_id -> {id: Chapter}

        all_chapters = Chapter.objects.filter(subject__school=school, is_active=True).select_related('subject')
        for chapter in all_chapters:
            sub_id = chapter.subject_id
            if sub_id not in chapters_by_subject_name:
                chapters_by_subject_name[sub_id] = {}
            if sub_id not in chapters_by_subject_id:
                chapters_by_subject_id[sub_id] = {}

            name_lower = chapter.name.lower()
            if name_lower not in chapters_by_subject_name[sub_id]:
                chapters_by_subject_name[sub_id][name_lower] = []
            chapters_by_subject_name[sub_id][name_lower].append(chapter)

            chapters_by_subject_id[sub_id][chapter.pk] = chapter

        errors_list: list[dict] = []
        questions_to_create: list[Question] = []

        for idx, row in enumerate(rows, start=2):
            try:
                question = self._validate_and_build_question(
                    row, school, user, idx,
                    subjects_cache, chapters_by_subject_name, chapters_by_subject_id
                )
                questions_to_create.append(question)
            except Exception as exc:
                errors_list.append({'row': idx, 'error': str(exc)})

        if questions_to_create:
            with transaction.atomic():
                Question.objects.bulk_create(questions_to_create)
                # An imported question with no option rows would be delivered to
                # students as a prompt with nothing to pick, and score everyone
                # zero. The importer's columns are the legacy four, so the rows
                # are synthesised from them here.
                self._create_options_for_imported(questions_to_create)

        return {
            'total': len(rows),
            'success': len(questions_to_create),
            'fail': len(errors_list),
            'errors': errors_list,
        }

    @staticmethod
    def _create_options_for_imported(questions: list[Question]) -> None:
        """Turn each imported question's four legacy columns into option rows.

        ``bulk_create`` returns rows with primary keys on PostgreSQL, so the
        options can be inserted in one further statement rather than one per
        question.
        """
        options: list[QuestionOption] = []
        for question in questions:
            if question.pk is None:
                logger.error(
                    'Imported question has no pk; cannot create its options. '
                    'Question text: %.60s', question.question_text,
                )
                continue
            for index, letter in enumerate(('a', 'b', 'c', 'd'), start=1):
                text = (getattr(question, f'option_{letter}') or '').strip()
                if not text:
                    continue
                options.append(
                    QuestionOption(
                        question_id=question.pk,
                        role=QuestionOption.Role.CHOICE,
                        order=index,
                        text=text,
                        is_correct=(question.correct_option == letter),
                    )
                )
        if options:
            QuestionOption.objects.bulk_create(options, batch_size=1000)

    def _parse_difficulty_and_marks(self, row: dict) -> tuple[str, Decimal, Decimal]:
        correct_option = row.get('correct_option', '').strip().lower()
        difficulty = row.get('difficulty', '').strip().lower()
        marks_raw = row.get('marks', '').strip()
        negative_marks_raw = row.get('negative_marks', '').strip()

        if correct_option not in ('a', 'b', 'c', 'd'):
            raise ValueError(f'correct_option must be a, b, c, or d — got "{correct_option}".')
        if difficulty not in ('easy', 'medium', 'hard'):
            raise ValueError(f'difficulty must be easy, medium, or hard — got "{difficulty}".')

        try:
            marks = Decimal(str(marks_raw))
        except (InvalidOperation, ValueError):
            raise ValueError(f'marks must be a number — got "{marks_raw}".')

        negative_marks = Decimal('0')
        if negative_marks_raw:
            try:
                negative_marks = Decimal(str(negative_marks_raw))
            except (InvalidOperation, ValueError):
                raise ValueError(f'negative_marks must be a number — got "{negative_marks_raw}".')

        return difficulty, marks, negative_marks

    def _resolve_subject_and_chapter_cached(
        self, row: dict, school: School, subjects_cache: dict,
        chapters_by_subject_name: dict, chapters_by_subject_id: dict
    ) -> tuple[Subject, Chapter]:
        subject_id_raw = row.get('subject_id', '').strip()
        if not subject_id_raw:
            raise ValueError('subject_id (the Subject ID, e.g. KA_MAT_10) is required.')

        subject = subjects_cache.get(subject_id_raw.lower())
        if subject is None:
            if subject_id_raw.isdigit():
                raise ValueError(
                    f'Subject ID "{subject_id_raw}" is not valid. Use the Subject ID '
                    f'shown on the Subjects page (e.g. KA_MAT_10), not a number.'
                )
            raise ValueError(
                f'Subject ID "{subject_id_raw}" not found in this school. '
                f'Check the Subjects page for the correct ID.'
            )

        chapter_id_raw = row.get('chapter_id', '').strip()
        chapter_name_raw = row.get('chapter_name', '').strip()

        if chapter_id_raw:
            try:
                chapter_id = int(chapter_id_raw)
            except (ValueError, TypeError):
                raise ValueError(
                    f'chapter_id must be an integer — got "{chapter_id_raw}".'
                )

            sub_id_chapters = chapters_by_subject_id.get(subject.id, {})
            chapter = sub_id_chapters.get(chapter_id)
            if chapter is None:
                raise ValueError(
                    f'Chapter with id={chapter_id} does not exist '
                    f'under subject "{subject.name}".'
                )
        elif chapter_name_raw:
            sub_name_chapters = chapters_by_subject_name.get(subject.id, {})
            matches = sub_name_chapters.get(chapter_name_raw.lower(), [])

            if len(matches) == 0:
                raise ValueError(
                    f'Chapter "{chapter_name_raw}" not found under '
                    f'subject "{subject.name}".'
                )
            if len(matches) > 1:
                raise ValueError(
                    f'Multiple chapters named "{chapter_name_raw}" — '
                    f'please use chapter_id instead.'
                )
            chapter = matches[0]
        else:
            raise ValueError(
                'Either chapter_id or chapter_name must be provided.'
            )

        return subject, chapter

    def _validate_and_build_question(
        self, row: dict, school: School, user, row_num: int,
        subjects_cache: dict, chapters_by_subject_name: dict, chapters_by_subject_id: dict
    ) -> Question:
        """Validate a single row and build a Question object without saving to DB."""
        question_text = row.get('question_text', '').strip()
        option_a = row.get('option_a', '').strip()
        option_b = row.get('option_b', '').strip()
        option_c = row.get('option_c', '').strip()
        option_d = row.get('option_d', '').strip()
        correct_option = row.get('correct_option', '').strip().lower()
        explanation = row.get('explanation', '').strip()

        # Required field checks
        if not question_text:
            raise ValueError('question_text is required.')
        if not all([option_a, option_b, option_c, option_d]):
            raise ValueError('All four options (option_a through option_d) are required.')

        difficulty, marks, negative_marks = self._parse_difficulty_and_marks(row)
        subject, chapter = self._resolve_subject_and_chapter_cached(
            row, school, subjects_cache, chapters_by_subject_name, chapters_by_subject_id
        )

        # Safety net
        if subject.school_id != school.pk:
            raise ValueError(f'Subject "{subject.name}" does not belong to the selected school.')
        if chapter.subject_id != subject.pk:
            raise ValueError(f'Chapter "{chapter.name}" does not belong to subject "{subject.name}".')

        lesson = row.get('lesson', '').strip()
        if lesson:
            valid_lessons = chapter.lessons or []
            if lesson not in valid_lessons:
                raise ValueError(
                    f'Lesson "{lesson}" is not valid for chapter "{chapter.name}". '
                    f'Available lessons: {", ".join(valid_lessons) or "None"}'
                )

        return Question(
            school=school,
            subject=subject,
            chapter=chapter,
            lesson=lesson,
            created_by=user,
            question_text=question_text,
            option_a=option_a,
            option_b=option_b,
            option_c=option_c,
            option_d=option_d,
            correct_option=correct_option,
            explanation=explanation,
            difficulty=difficulty,
            marks=marks,
            negative_marks=negative_marks,
        )
