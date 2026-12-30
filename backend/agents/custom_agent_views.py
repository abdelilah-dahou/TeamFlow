"""API for the AI agents a workspace defines itself. Only its owner and admins may use it."""

from django.shortcuts import get_object_or_404
from rest_framework import generics, permissions
from rest_framework.exceptions import PermissionDenied

from .approvals import can_decide
from .custom_agents import CustomAgentSerializer
from .models import CustomAgent


class _CustomAgentAccess:
    permission_classes = [permissions.IsAuthenticated]
    serializer_class = CustomAgentSerializer
    pagination_class = None
    filter_backends = []

    def check_permissions(self, request):
        super().check_permissions(request)
        organization = request.user.organization
        # Instructions steer the model, so the people who may release code write them.
        if organization is None or not can_decide(request.user, organization):
            raise PermissionDenied("Only a workspace owner or admin can manage AI agents.")

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return CustomAgent.objects.none()
        return CustomAgent.objects.filter(
            user__organization=self.request.user.organization
        ).select_related("user")


class CustomAgentsView(_CustomAgentAccess, generics.ListCreateAPIView):
    """List this workspace's custom agents, or create one."""


class CustomAgentDetailView(_CustomAgentAccess, generics.RetrieveUpdateAPIView):
    """Read or change one custom agent. Another workspace's agent is a 404."""

    http_method_names = ["get", "patch", "head", "options"]

    def get_object(self):
        return get_object_or_404(self.get_queryset(), pk=self.kwargs["agent_id"])
