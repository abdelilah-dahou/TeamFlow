from django.contrib import admin

from teamflow.admin_badges import badge

from .models import Project


@admin.register(Project)
class ProjectAdmin(admin.ModelAdmin):
    list_display = ["name", "status_badge", "owner", "organization", "created_at"]
    list_filter = ["status", "organization", "created_at"]
    search_fields = ["name", "description"]
    readonly_fields = ["created_at", "updated_at"]

    def status_badge(self, obj):
        return badge(obj.status)
    status_badge.short_description = "Status"
    status_badge.admin_order_field = "status"
