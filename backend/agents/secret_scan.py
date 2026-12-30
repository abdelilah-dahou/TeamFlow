"""Recognize text that looks like a password or key, before it leaves or enters a ticket."""

import re

from .untrusted_text import strip_invisible_unicode

# Catches common mistakes, not every secret. People are told to check as well.
SECRET_PATTERN = re.compile(
    "|".join(
        (
            r"\b(?:gh[pousr]_|github_pat_|glpat-|xox[abeprs]-|sk-|sk_live_|rk_live_|whsec_|hf_)[\w-]{12,}",
            r"\bAIza[\w-]{30,}",
            r"\b(?:AKIA|ASIA)[A-Z0-9]{16}\b",
            r"\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]{10,}",
            r"-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----)?",
            r"(?i:\b[a-z][a-z0-9+.-]*://[^\s:/@]*:[^\s/@]+@)",
            r"(?i:\bbearer\s+[\w.~+/-]{20,})",
            r"(?i:(?:password|passwd|pwd|secret|token|api[_ -]?key|mot de passe)[\"']?\s*(?:[:=]|is\b)\s*[\"']?"
            r"(?=[^\s\"']*\d)[^\s\"']{8,})",
        )
    )
)


def _has_secret(text: str, known: tuple[str, ...]) -> bool:
    return any(value and value in text for value in known) or bool(SECRET_PATTERN.search(text))


def contains_secret(text: str, known: tuple[str, ...] = ()) -> bool:
    """`known` are configured values that must never appear, whatever they look like."""
    if _has_secret(text, known):
        return True
    cleaned = strip_invisible_unicode(text)
    return cleaned != text and _has_secret(cleaned, known)


def remove_secrets(text: str, known: tuple[str, ...] = ()) -> str:
    text = strip_invisible_unicode(text)
    for value in sorted((v for v in known if v), key=len, reverse=True):
        text = text.replace(value, "[removed]")
    return SECRET_PATTERN.sub("[removed: looked like a password or key]", text)
