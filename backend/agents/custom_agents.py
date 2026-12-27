"""Create, change and look up the AI agents a workspace defines itself."""

from __future__ import annotations

import re

from django.contrib.auth import get_user_model
from django.db import IntegrityError, transaction
from django.utils.text import slugify
from rest_framework import serializers

from .models import CustomAgent
from .users import CUSTOM_AGENT_PREFIX, _scoped_email

User = get_user_model()

MAX_SLUG_LENGTH = 40


def custom_agent_for(task) -> CustomAgent | None:
    """The custom agent a ticket is assigned to; None for people and built-in agents."""
    assignee = task.assignee
    if assignee is None or not assignee.agent_key.startswith(CUSTOM_AGENT_PREFIX):
        return None
    agent = CustomAgent.objects.select_related("user").filter(
        user=assignee,
        user__organization_id=task.organization_id,
    ).first()
    if agent is None:
        raise serializers.ValidationError({"detail": "This ticket's agent is not set up in this workspace."})
    if not agent.user.is_active:
        raise serializers.ValidationError({"detail": f"{agent.user.name} is turned off."})
    return agent


class CustomAgentSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="user.name", max_length=100)
    agent_key = serializers.CharField(source="user.agent_key", read_only=True)
    is_active = serializers.BooleanField(source="user.is_active", required=False)
    instructions = serializers.CharField(max_length=8000)

    class Meta:
        model = CustomAgent
        fields = [
            "id",
            "user",
            "name",
            "agent_key",
            "title",
            "instructions",
            "can_write_code",
            "is_active",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "user", "created_at", "updated_at"]

    def validate_name(self, value):
        # The name is written into the model's instructions and git author lines.
        if re.search(r"[\x00-\x1f\x7f<>]", value):
            raise serializers.ValidationError("Use a plain one-line name.")
        if not self.instance and not slugify(value):
            raise serializers.ValidationError("Use at least one letter or number.")
        return value

    @transaction.atomic
    def create(self, validated_data):
        seat = validated_data.pop("user")
        creator = self.context["request"].user
        organization = creator.organization
        slug = slugify(seat["name"])[:MAX_SLUG_LENGTH].strip("-")
        user = User(
            email=_scoped_email(f"{CUSTOM_AGENT_PREFIX}{slug}", organization.id),
            agent_key=f"{CUSTOM_AGENT_PREFIX}{slug}",
            organization=organization,
            role=User.Role.MEMBER,
        )
        user.set_unusable_password()
        self._apply_seat(user, seat, validated_data["title"])
        try:
            with transaction.atomic():
                user.save()
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {"name": ["An AI agent with this name already exists."]}
            ) from exc
        return CustomAgent.objects.create(user=user, created_by=creator, **validated_data)

    @transaction.atomic
    def update(self, instance, validated_data):
        seat = validated_data.pop("user", {})
        instance = super().update(instance, validated_data)
        self._apply_seat(instance.user, seat, instance.title)
        instance.user.save()
        return instance

    @staticmethod
    def _apply_seat(user, seat, title):
        user.name = seat.get("name", user.name)
        user.is_active = seat.get("is_active", user.is_active)
        user.user_status = User.Status.ACTIVE if user.is_active else User.Status.DISABLED
        user.bio = f"Custom AI agent: {title}"
