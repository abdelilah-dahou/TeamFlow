"""
Send a ticket to a bot on someone's computer, and bring its answer back.

TeamFlow never contacts that computer. A small relay there (`teamflow bot-relay`, see
docs/BOT_RELAY.md) asks for tickets and reports back, using a secret of its own. The bots can
act on a real machine, so:

- Nothing is queued or handed out until the operator sets the relay's secret and workspace.
- Only a workspace owner or admin can send, one ticket at a time, to a bot named in BOTS.
- The relay's secret opens only these handoffs, never the rest of the API.
- A ticket nobody fetched within an hour is dropped, so an old click never wakes a bot later.
- An answer becomes a ticket comment. It can move the ticket to review, never further.
"""

from __future__ import annotations

import hmac
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers
from rest_framework.exceptions import APIException, NotFound

from tasks.models import Comment, TaskActivity

from .custom_agent_runner import hand_over_for_review
from .events import emit_agent_event, ensure_task_organization
from .models import BotHandoff, CustomAgent
from .secret_scan import contains_secret, remove_secrets
from .untrusted_text import strip_card_markers
from .users import CUSTOM_AGENT_PREFIX

# Agents that may be sent, by the name they were created with. The relay has its own list too.
BOTS = frozenset({"abdelilah", "asta", "audit", "identity-hub", "selfclick", "software-factory"})
MIN_SECRET_LENGTH = 32
MAX_SENDS_PER_HOUR = 10
MAX_REPLIES = 5
MAX_REPLY = 20000
DELIVERY_WINDOW = timedelta(hours=1)
ANSWER_WINDOW = timedelta(hours=24)
LATE_ANSWER_WINDOW = timedelta(days=7)

Status = BotHandoff.Status


class RelayUnavailable(APIException):
    """The feature is off or half configured; the request itself is fine."""

    status_code = 503
    default_detail = "Sending tickets to bots is not set up."


def _is_on() -> bool:
    return len(settings.BOT_RELAY_SECRET) >= MIN_SECRET_LENGTH and settings.BOT_RELAY_WORKSPACE_ID > 0


def is_enabled_for(organization_id: int | None) -> bool:
    """The bots belong to one workspace, never to every tenant."""
    return _is_on() and organization_id == settings.BOT_RELAY_WORKSPACE_ID


def is_relay(authorization: str) -> bool:
    expected = f"Bearer {settings.BOT_RELAY_SECRET}"
    return _is_on() and hmac.compare_digest(authorization.encode(), expected.encode())


def bot_for(agent: CustomAgent) -> str | None:
    slug = agent.user.agent_key.removeprefix(CUSTOM_AGENT_PREFIX)
    return slug if slug in BOTS else None


def _known_secrets() -> tuple[str, ...]:
    return (settings.BOT_RELAY_SECRET, settings.SECRET_KEY)


def _workspace_handoffs():
    return BotHandoff.objects.filter(task__organization_id=settings.BOT_RELAY_WORKSPACE_ID)


def _emit(handoff: BotHandoff, event_type: str, message: str, sender_key: str = "") -> None:
    emit_agent_event(
        task=handoff.task,
        session_id=f"bot-handoff-{handoff.id}",
        event_type=event_type,
        message=message,
        sender_key=sender_key,
    )


def drop_stale() -> None:
    """End handoffs nobody fetched, confirmed or answered in time."""
    now = timezone.now()
    handoffs = _workspace_handoffs()
    handoffs.filter(status=Status.QUEUED, created_at__lt=now - DELIVERY_WINDOW).update(
        status=Status.FAILED, error="The relay did not fetch the ticket within an hour. Is it running?"
    )
    handoffs.filter(status=Status.DELIVERING, created_at__lt=now - DELIVERY_WINDOW).update(
        status=Status.FAILED,
        error="The relay took the ticket but never confirmed it. Look at the bot's chats before sending again.",
    )
    handoffs.filter(status=Status.WAITING, created_at__lt=now - ANSWER_WINDOW).update(status=Status.EXPIRED)


def send(task, agent: CustomAgent, sender) -> BotHandoff:
    """Queue one ticket for the relay. The caller has checked who is asking."""
    ensure_task_organization(task)
    if not is_enabled_for(task.organization_id):
        raise RelayUnavailable()
    bot = bot_for(agent)
    if bot is None:
        raise serializers.ValidationError({"detail": f"{agent.user.name} is not one of the relay's bots."})
    if contains_secret(f"{task.title}\n{task.description or ''}", _known_secrets()):
        raise serializers.ValidationError(
            {"detail": "This ticket seems to contain a password or key. Remove it before sending."}
        )
    drop_stale()
    if _workspace_handoffs().filter(created_at__gt=timezone.now() - timedelta(hours=1)).count() >= MAX_SENDS_PER_HOUR:
        raise serializers.ValidationError(
            {"detail": f"Only {MAX_SENDS_PER_HOUR} tickets an hour can go to bots. Try again later."}
        )
    try:
        with transaction.atomic():
            handoff = BotHandoff.objects.create(
                task=task,
                agent=agent,
                sent_by=sender,
                bot=bot,
                title=task.title,
                description=task.description or "",
            )
    except IntegrityError as exc:
        raise serializers.ValidationError({"detail": "This ticket is already with a bot."}) from exc
    TaskActivity.objects.create(task=task, actor=sender, action="sent_to_bot", details={"bot": bot})
    _emit(handoff, "handoff", f"The ticket is queued for the bot {agent.user.name}.")
    return handoff


def claim(relay_id: str) -> BotHandoff | None:
    """
    Give the relay the oldest ticket to deliver.

    A ticket the same relay took but never confirmed comes back, because the reply may have been
    lost; the relay recognizes its key. Another relay never gets it, so no bot is asked twice.
    """
    drop_stale()
    with transaction.atomic():
        handoffs = _workspace_handoffs().select_for_update(of=("self",)).order_by("id")
        taken = handoffs.filter(status=Status.DELIVERING, relay_id=relay_id).first()
        if taken:
            return taken
        handoff = handoffs.filter(status=Status.QUEUED).first()
        if handoff:
            handoff.status = Status.DELIVERING
            handoff.relay_id = relay_id
            handoff.save(update_fields=["status", "relay_id"])
        return handoff


def _locked(key, relay_id: str) -> BotHandoff:
    handoff = (
        _workspace_handoffs()
        .select_for_update(of=("self",))
        .select_related("task__project", "task__organization", "agent__user")
        .filter(key=key, relay_id=relay_id, created_at__gt=timezone.now() - LATE_ANSWER_WINDOW)
        .exclude(status=Status.QUEUED)
        .first()
    )
    if handoff is None:
        raise NotFound("This relay has no such ticket.")
    return handoff


@transaction.atomic
def report_sent(key, relay_id: str) -> None:
    handoff = _locked(key, relay_id)
    if handoff.status == Status.DELIVERING:
        handoff.status = Status.WAITING
        handoff.save(update_fields=["status"])
        _emit(handoff, "handoff", f"The ticket reached {handoff.agent.user.name}. The answer will be a comment.")


@transaction.atomic
def report_failed(key, relay_id: str, error: str) -> None:
    handoff = _locked(key, relay_id)
    if handoff.status == Status.DELIVERING:
        handoff.status = Status.FAILED
        handoff.error = remove_secrets(error, _known_secrets())[:300]
        handoff.save(update_fields=["status", "error"])
        _emit(handoff, "failed", f"The ticket did not reach {handoff.agent.user.name}: {handoff.error}")


@transaction.atomic
def report_answer(key, relay_id: str, message_id: str, body: str) -> None:
    """Copy one reply to the ticket. The same message twice, or a sixth reply, changes nothing."""
    handoff = _locked(key, relay_id)
    if message_id in handoff.reply_ids or len(handoff.reply_ids) >= MAX_REPLIES:
        return
    handoff.reply_ids = [*handoff.reply_ids, message_id]
    handoff.status = Status.ANSWERED
    handoff.error = ""
    handoff.save(update_fields=["reply_ids", "status", "error"])
    agent = handoff.agent
    answer = remove_secrets(strip_card_markers(body.strip()), _known_secrets())[:MAX_REPLY]
    Comment.objects.create(task=handoff.task, author=agent.user, body=answer)
    hand_over_for_review(agent, handoff.task)
    _emit(
        handoff,
        "completed",
        f"{agent.user.name} answered. The answer is in the ticket's comments.",
        agent.user.agent_key,
    )
