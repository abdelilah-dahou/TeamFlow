"""API for sending a ticket to its bot, and for the relay that carries it there."""

from django.conf import settings
from rest_framework import permissions, serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .approvals import can_decide
from .bot_relay import (
    bot_for,
    claim,
    drop_stale,
    is_enabled_for,
    is_relay,
    report_answer,
    report_failed,
    report_sent,
    send,
    ticket_content_hash,
)
from .custom_agents import custom_agent_for
from .models import CustomAgent
from .views import get_visible_task_or_404


def _describe(request, task) -> dict:
    enabled = is_enabled_for(task.organization_id)
    if enabled:
        drop_stale()
    agent = CustomAgent.objects.select_related("user").filter(user=task.assignee_id).first()
    bot = bot_for(agent) if agent else None
    handoff = task.bot_handoffs.select_related("agent__user").first()
    description = task.description or ""
    return {
        "can_send": bool(enabled and bot and can_decide(request.user, task.organization)),
        "bot": bot,
        "content_hash": ticket_content_hash(task.title, description),
        "ticket": {"title": task.title, "description": description},
        "handoff": handoff
        and {
            "agent_name": handoff.agent.user.name,
            "status": handoff.status,
            "error": handoff.error,
            "created_at": handoff.created_at,
        },
    }


class SendHandoffSerializer(serializers.Serializer):
    content_hash = serializers.RegexField(
        r"^[0-9a-f]{64}$",
        max_length=64,
        error_messages={
            "required": "Confirm the ticket text before sending it to a bot.",
            "invalid": "Confirm the ticket text before sending it to a bot.",
        },
    )


class BotHandoffView(APIView):
    """Read a ticket's latest handoff, or queue the ticket for the bot it is assigned to."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, task_id):
        return Response(_describe(request, get_visible_task_or_404(request, task_id)))

    def post(self, request, task_id):
        task = get_visible_task_or_404(request, task_id)
        # The bots can act on a real computer, so this is stricter than running an agent here.
        if not can_decide(request.user, task.organization):
            raise PermissionDenied("Only a workspace owner or admin can send tickets to bots.")
        agent = custom_agent_for(task)
        if agent is None:
            raise serializers.ValidationError({"detail": "Assign the ticket to a custom AI agent first."})
        serializer = SendHandoffSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        send(task, agent, request.user, content_hash=serializer.validated_data["content_hash"])
        task.refresh_from_db()
        return Response(_describe(request, task), status=status.HTTP_201_CREATED)


class BotRelayRateThrottle(SimpleRateThrottle):
    """Throttle relay endpoints before secret checks so invalid-secret guessing is rate-limited."""

    scope = "bot_relay"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}

    def get_rate(self):
        return getattr(settings, "BOT_RELAY_THROTTLE_RATE", "60/min") or None


class IsRelay(permissions.BasePermission):
    message = "The relay's secret was not accepted, or the relay is turned off in TeamFlow."

    def has_permission(self, request, view):
        return is_relay(request.headers.get("Authorization", ""))


class ClaimSerializer(serializers.Serializer):
    relay_id = serializers.CharField(max_length=64)


class ReportSerializer(ClaimSerializer):
    result = serializers.ChoiceField(choices=["sent", "failed", "answered"])
    error = serializers.CharField(max_length=1000, default="The relay gave no reason.")
    message_id = serializers.CharField(max_length=100, required=False)
    body = serializers.CharField(max_length=100_000, required=False)

    def validate(self, attrs):
        if attrs["result"] == "answered" and not (attrs.get("message_id") and attrs.get("body")):
            raise serializers.ValidationError("An answer needs a message_id and a body.")
        return attrs


class RelayView(APIView):
    """Only the relay's own secret opens these; a user's session does not."""

    authentication_classes = []
    permission_classes = [IsRelay]
    throttle_classes = [BotRelayRateThrottle]

    def initial(self, request, *args, **kwargs):
        self.format_kwarg = self.get_format_suffix(**kwargs)
        neg = self.perform_content_negotiation(request)
        request.accepted_renderer, request.accepted_media_type = neg
        version, scheme = self.determine_version(request, *args, **kwargs)
        request.version, request.versioning_scheme = version, scheme
        self.check_throttles(request)
        self.perform_authentication(request)
        self.check_permissions(request)

    @staticmethod
    def _valid(serializer_class, request) -> dict:
        serializer = serializer_class(data=request.data)
        serializer.is_valid(raise_exception=True)
        return serializer.validated_data


class BotRelayClaimView(RelayView):
    def post(self, request):
        handoff = claim(self._valid(ClaimSerializer, request)["relay_id"])
        return Response(
            {
                "handoff": handoff
                and {
                    "key": str(handoff.key),
                    "ticket": handoff.task_id,
                    "bot": handoff.bot,
                    "title": handoff.title,
                    "description": handoff.description,
                }
            }
        )


class BotRelayReportView(RelayView):
    def post(self, request, key):
        data = self._valid(ReportSerializer, request)
        relay_id = data["relay_id"]
        if data["result"] == "sent":
            report_sent(key, relay_id)
        elif data["result"] == "failed":
            report_failed(key, relay_id, data["error"])
        else:
            report_answer(key, relay_id, data["message_id"], data["body"])
        return Response({"ok": True})
