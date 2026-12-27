from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from teamflow.admin_badges import badge

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    ordering = ["email"]
    list_display = ["email", "name", "role_badge", "staff_status_badge", "is_active", "date_joined"]
    list_filter = ["role", "is_staff", "is_superuser", "is_active", "date_joined"]
    search_fields = ["email", "name"]
    readonly_fields = ["last_login", "date_joined"]
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Profile", {"fields": ("name", "role", "avatar_url")}),
        ("Permissions", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("Important dates", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (
            None,
            {
                "classes": ("wide",),
                "fields": ("email", "name", "role", "password1", "password2"),
            },
        ),
    )

    def role_badge(self, obj):
        return badge(obj.role, obj.get_role_display())
    role_badge.short_description = "Role"
    role_badge.admin_order_field = "role"

    def staff_status_badge(self, obj):
        if obj.is_superuser:
            return badge("superuser")
        return badge("staff" if obj.is_staff else "user")
    staff_status_badge.short_description = "Access Tier"
