"""API for sending a ticket to its bot on GitHub. Only a person who runs the workspace may send."""

from rest_framework import permissions, status
from rest_framework.exceptions import NotFound, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView

from .approvals import can_decide
from .custom_agents import custom_agent_for
from .github_handoff import collect_answers, is_enabled_for, send
from .models import GitHubHandoff
from .views import get_visible_task_or_404


def _describe(request, task) -> dict:
    enabled = is_enabled_for(task.organization_id)
    handoff = task.github_handoffs.exclude(issue_number=None).select_related("agent__user").first()
    return {
        "can_send": enabled and can_decide(request.user, task.organization),
        "handoff": handoff
        and {
            "agent_name": handoff.agent.user.name,
            "issue_url": handoff.issue_url,
            "status": handoff.status,
            "ignored_comments": handoff.ignored_comments,
            "created_at": handoff.created_at,
        },
    }


def _task_for_manager(request, task_id):
    task = get_visible_task_or_404(request, task_id)
    # The bots can act on real machines, so this is stricter than running an agent here.
    if not can_decide(request.user, task.organization):
        raise PermissionDenied("Only a workspace owner or admin can send tickets to GitHub.")
    return task


class GitHubHandoffView(APIView):
    """Read a ticket's latest handoff, or open a GitHub issue for the bot it is assigned to."""

    permission_classes = [permissions.IsAuthenticated]

    def get(self, request, task_id):
        return Response(_describe(request, get_visible_task_or_404(request, task_id)))

    def post(self, request, task_id):
        task = _task_for_manager(request, task_id)
        agent = custom_agent_for(task)
        if agent is None:
            return Response(
                {"detail": "Assign the ticket to a custom AI agent first."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        send(task, agent, request.user)
        return Response(_describe(request, task), status=status.HTTP_201_CREATED)


class GitHubHandoffCheckView(APIView):
    """Look for the bot's answer now instead of at the next scheduled look."""

    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, task_id):
        task = _task_for_manager(request, task_id)
        handoff = GitHubHandoff.objects.filter(task=task).exclude(issue_number=None).first()
        if handoff is None:
            raise NotFound("This ticket has not been sent to GitHub.")
        collect_answers(handoff.id)
        return Response(_describe(request, task))
