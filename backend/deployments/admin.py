from django.contrib import admin
from django.utils.html import format_html

from teamflow.admin_badges import badge

from .models import Deployment


@admin.register(Deployment)
class DeploymentAdmin(admin.ModelAdmin):
    list_display = ["project", "env_badge", "status_badge", "commit_sha_truncated", "triggered_by", "started_at"]
    list_filter = ["environment", "status", "organization", "started_at"]
    search_fields = ["commit_sha", "project__name", "triggered_by__email"]
    readonly_fields = ["started_at", "finished_at"]

    def env_badge(self, obj):
        return badge(obj.environment)
    env_badge.short_description = "Environment"
    env_badge.admin_order_field = "environment"

    def status_badge(self, obj):
        return badge(obj.status)
    status_badge.short_description = "Status"
    status_badge.admin_order_field = "status"

    def commit_sha_truncated(self, obj):
        sha = obj.commit_sha[:8] if obj.commit_sha else "—"
        return format_html('<code>{}</code>', sha)
    commit_sha_truncated.short_description = "Commit"
