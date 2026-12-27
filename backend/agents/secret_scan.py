"""Recognize text that looks like a password or key, before it leaves or enters a ticket."""

import re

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


def contains_secret(text: str, known: tuple[str, ...] = ()) -> bool:
    """`known` are configured values that must never appear, whatever they look like."""
    return any(value and value in text for value in known) or bool(SECRET_PATTERN.search(text))


def remove_secrets(text: str, known: tuple[str, ...] = ()) -> str:
    for value in filter(None, known):
        text = text.replace(value, "[removed]")
    return SECRET_PATTERN.sub("[removed: looked like a password or key]", text)
