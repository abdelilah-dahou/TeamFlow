"""Status labels for the admin lists, drawn with the brand chart's badge classes (teamflow_admin.css)."""

import re

from django.utils.html import format_html

_TONE_BY_VALUE = {
    "success": ("active", "trialing", "deployed", "success", "done", "completed", "replayed", "resolved", "published"),
    "warning": ("pending", "in_progress", "high", "paused", "on_hold"),
    "info": ("in_review", "running", "building", "planning", "medium", "staging"),
    "danger": ("failed", "urgent", "past_due", "canceled", "unpaid"),
}
_TONES = {value: tone for tone, values in _TONE_BY_VALUE.items() for value in values}


def badge(value, label=None):
    """A badge coloured by what the value means; values without a meaning, such as roles, stay neutral."""
    text = str(label if label is not None else value).replace("_", " ")
    if text.isupper() and len(text) > 3 or text.islower():
        text = text.capitalize()
    text = re.sub(r"(?<= )[A-Z][a-z]+", lambda word: word.group().lower(), text)
    return format_html('<span class="tf-status tf-status-{}">{}</span>', _TONES.get(str(value).lower(), "neutral"), text)
