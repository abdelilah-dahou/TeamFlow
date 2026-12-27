from django.contrib import admin

from teamflow.admin_badges import badge

from .models import Comment, Task


@admin.register(Task)
class TaskAdmin(admin.ModelAdmin):
    list_display = ["title", "project", "task_type", "status_badge", "priority_badge", "assignee", "organization", "created_at"]
    list_filter = ["status", "priority", "task_type", "project", "organization"]
    search_fields = ["title", "description"]
    readonly_fields = ["created_at", "updated_at"]

    def status_badge(self, obj):
        return badge(obj.status, obj.get_status_display())
    status_badge.short_description = "Status"
    status_badge.admin_order_field = "status"

    def priority_badge(self, obj):
        return badge(obj.priority, obj.get_priority_display())
    priority_badge.short_description = "Priority"
    priority_badge.admin_order_field = "priority"


@admin.register(Comment)
class CommentAdmin(admin.ModelAdmin):
    list_display = ["task", "author", "created_at"]
    list_filter = ["task__project", "created_at"]
    search_fields = ["body", "task__title", "author__email"]
    readonly_fields = ["created_at"]
