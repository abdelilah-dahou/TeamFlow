from django.contrib import admin

from teamflow.admin_badges import badge

from .models import Membership, Organization


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ["name", "tier_badge", "status_badge", "created_at"]
    list_filter = ["subscription_tier", "subscription_status", "created_at"]
    search_fields = ["name"]
    readonly_fields = ["created_at"]

    def tier_badge(self, obj):
        return badge(obj.subscription_tier)
    tier_badge.short_description = "Tier"
    tier_badge.admin_order_field = "subscription_tier"

    def status_badge(self, obj):
        return badge(obj.subscription_status)
    status_badge.short_description = "Status"
    status_badge.admin_order_field = "subscription_status"


@admin.register(Membership)
class MembershipAdmin(admin.ModelAdmin):
    list_display = ["user", "organization", "role", "status", "created_at"]
    list_filter = ["role", "status", "created_at"]
    search_fields = ["user__email", "organization__name"]
    raw_id_fields = ["user", "organization", "invited_by"]
    readonly_fields = ["created_at", "updated_at"]
