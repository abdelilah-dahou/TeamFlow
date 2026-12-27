from django.contrib import admin
from django.utils.html import format_html

from teamflow.admin_badges import badge

from .models import AgentExecutionTrace, AgentEvent, CodebaseEmbedding


@admin.register(AgentExecutionTrace)
class AgentExecutionTraceAdmin(admin.ModelAdmin):
    list_display = ["id", "task", "session_id", "status_badge", "tokens_display", "cost_usd", "duration_seconds", "created_at"]
    list_filter = ["status", "created_at"]
    search_fields = ["session_id", "task__title"]
    readonly_fields = ["created_at", "finished_at"]

    def status_badge(self, obj):
        return badge(obj.status)
    status_badge.short_description = "Status"
    status_badge.admin_order_field = "status"

    def tokens_display(self, obj):
        return format_html("<code>{}</code>", f"{obj.tokens_used:,}")
    tokens_display.short_description = "Tokens"
    tokens_display.admin_order_field = "tokens_used"


@admin.register(AgentEvent)
class AgentEventAdmin(admin.ModelAdmin):
    list_display = ["id", "session_id", "event_type", "sender_key", "recipient_key", "task", "created_at"]
    list_filter = ["event_type", "organization", "project", "created_at"]
    search_fields = ["session_id", "sender_key", "recipient_key", "message"]
    readonly_fields = ["created_at"]


@admin.register(CodebaseEmbedding)
class CodebaseEmbeddingAdmin(admin.ModelAdmin):
    list_display = ["file_path", "chunk_index", "project", "organization", "created_at"]
    list_filter = ["project", "organization", "created_at"]
    search_fields = ["file_path", "content"]
    readonly_fields = ["created_at", "updated_at"]
