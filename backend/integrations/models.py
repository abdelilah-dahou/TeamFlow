import base64
import hashlib
import os

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings
from django.db import models
from organizations.models import Organization

_ENC_PREFIX = "enc:v1:"


def _derive_integration_key() -> bytes:
    raw = (getattr(settings, "INTEGRATION_ENCRYPTION_KEY", "") or os.environ.get("INTEGRATION_ENCRYPTION_KEY") or settings.SECRET_KEY).encode("utf-8")
    return hashlib.sha256(raw).digest()


def _b64(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def encrypt_integration_secret(plaintext: str) -> str:
    if not plaintext or plaintext.startswith(_ENC_PREFIX):
        return plaintext
    iv = os.urandom(12)
    ct_and_tag = AESGCM(_derive_integration_key()).encrypt(iv, plaintext.encode("utf-8"), None)
    ct, tag = ct_and_tag[:-16], ct_and_tag[-16:]
    return _ENC_PREFIX + ".".join(_b64(part) for part in (iv, tag, ct))


def decrypt_integration_secret(stored: str) -> str:
    if not stored or not stored.startswith(_ENC_PREFIX):
        return stored
    parts = stored[len(_ENC_PREFIX):].split(".")
    if len(parts) != 3:
        raise ValueError("Malformed encrypted integration secret")
    iv, tag, ct = (_unb64(part) for part in parts)
    if len(iv) != 12 or len(tag) != 16:
        raise ValueError("Invalid IV or authentication tag length in encrypted secret")
    return AESGCM(_derive_integration_key()).decrypt(iv, ct + tag, None).decode("utf-8")


class EncryptedSecretCharField(models.CharField):
    """Transparently seals integration credentials with AES-256-GCM at rest without altering DDL."""

    def deconstruct(self):
        name, _path, args, kwargs = super().deconstruct()
        return name, "django.db.models.CharField", args, kwargs

    def get_prep_value(self, value):
        prepared = super().get_prep_value(value)
        if not prepared:
            return prepared
        return encrypt_integration_secret(str(prepared))

    def from_db_value(self, value, expression, connection):
        if not value:
            return value
        return decrypt_integration_secret(str(value))


class SlackIntegration(models.Model):
    """
    Slack Workspace Integration settings per Organization.
    Stores Incoming Webhook URL, Bot Token, Channel Routing, and Event Toggles.
    """
    organization = models.OneToOneField(
        Organization,
        on_delete=models.CASCADE,
        related_name="slack_integration"
    )
    webhook_url = models.URLField(
        max_length=500,
        blank=True,
        help_text="Slack Incoming Webhook URL (e.g. https://hooks.slack.com/services/...)"
    )
    bot_token = EncryptedSecretCharField(
        max_length=255,
        blank=True,
        help_text="Slack Bot User OAuth Token (xoxb-...)"
    )
    default_channel = models.CharField(max_length=100, default="#general")
    devops_channel = models.CharField(max_length=100, default="#devops")
    qa_channel = models.CharField(max_length=100, default="#qa")
    seo_channel = models.CharField(max_length=100, default="#seo")
    
    is_enabled = models.BooleanField(default=True)
    notify_on_ticket_assigned = models.BooleanField(default=True)
    notify_on_deployment = models.BooleanField(default=True)
    notify_on_qa_rejection = models.BooleanField(default=True)
    notify_on_seo_drop = models.BooleanField(default=True)
    notify_on_agent_response = models.BooleanField(default=True)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"Slack Integration ({self.organization.name})"


class GitHubIntegration(models.Model):
    """
    GitHub Integration settings per Organization.
    Stores GitHub Personal Access Token (PAT), Default Organization/Owner,
    Default Repository Visibility, and cached account metadata.
    Used by the DevOps agent to provision and manage Git repositories.
    """
    class Visibility(models.TextChoices):
        PUBLIC = "public", "Public"
        PRIVATE = "private", "Private"

    organization = models.OneToOneField(
        Organization,
        on_delete=models.CASCADE,
        related_name="github_integration"
    )
    github_token = EncryptedSecretCharField(
        max_length=255,
        blank=True,
        help_text="GitHub Personal Access Token (ghp_... or gho_...) with repo/workflow scopes"
    )
    github_org = models.CharField(
        max_length=100,
        blank=True,
        default="",
        help_text="Default GitHub Organization or user login (e.g. organization-or-user)"
    )
    default_visibility = models.CharField(
        max_length=20,
        choices=Visibility.choices,
        default=Visibility.PUBLIC
    )
    auto_init = models.BooleanField(default=True, help_text="Automatically initialize README.md on creation")
    include_ci_workflow = models.BooleanField(default=True, help_text="Automatically inject DevOps GitHub Actions CI workflow")
    is_enabled = models.BooleanField(default=True)

    # Cached verified account info from GitHub API
    account_login = models.CharField(max_length=100, blank=True, default="")
    account_name = models.CharField(max_length=150, blank=True, default="")
    account_avatar_url = models.URLField(max_length=500, blank=True, default="")
    account_type = models.CharField(max_length=50, blank=True, default="User")
    public_repos_count = models.IntegerField(default=0)

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"GitHub Integration ({self.organization.name} - @{self.github_org or self.account_login or 'unconfigured'})"

