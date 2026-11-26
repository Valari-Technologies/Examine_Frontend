from django.contrib import admin

from .models import Question, QuestionAnswerKey, QuestionOption


class QuestionOptionInline(admin.TabularInline):
    model = QuestionOption
    extra = 0
    fields = ('role', 'order', 'text', 'is_correct', 'match_key', 'is_pinned')
    ordering = ('role', 'order')


class QuestionAnswerKeyInline(admin.StackedInline):
    model = QuestionAnswerKey
    extra = 0
    can_delete = True


@admin.register(Question)
class QuestionAdmin(admin.ModelAdmin):
    list_display = (
        'id', 'subject', 'chapter', 'question_type', 'difficulty',
        'marks', 'is_graded', 'is_active', 'created_at',
    )
    list_filter = ('question_type', 'difficulty', 'is_graded', 'is_active', 'subject', 'school')
    search_fields = ('question_text',)
    readonly_fields = ('created_at', 'updated_at')
    inlines = (QuestionOptionInline, QuestionAnswerKeyInline)
