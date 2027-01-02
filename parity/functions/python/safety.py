"""Step 4: embeddings, text neutralizing, secret scan, encryption, signatures."""

import hashlib
import hmac
import json
from types import SimpleNamespace
from unittest import mock

from agents.bot_relay import ticket_content_hash
from agents.git_service import sanitize_sensitive_data
from agents.rag import embeddings, ingest
from agents.secret_scan import contains_secret, remove_secrets
from agents.untrusted_text import neutralize_untrusted_markdown, strip_card_markers, strip_invisible_unicode
from deployments import providers
from django.test import override_settings
from integrations import models as integrations
from integrations.views import has_valid_slack_signature

from common import ODD_TEXTS, Group, Repeat, Split

ONE = [(name, [text]) for name, text in ODD_TEXTS]


def embeddings_group():
    group = Group("embeddings", 4, "backend/agents/rag/embeddings.py, ingest.py")
    group.add(
        "generate_embedding",
        ONE + [
            ("very long", [Repeat("Ticket 12: déployer la page 部署 🚀. ", 3000)]),
            ("10 000 different words", [" ".join(f"word{i}" for i in range(10000))]),
            ("one word of 50 000 letters", [Repeat("é", 50000)]),
        ],
        embeddings.generate_embedding,
        "384 numbers. $sparse lists only those that are not zero. Compared with a tolerance of 1e-9.",
    )
    vector = embeddings.generate_embedding
    group.add(
        "cosine_similarity",
        [
            ("same", [[0.6, 0.8], [0.6, 0.8]]),
            ("opposite", [[1.0, 0.0], [-1.0, 0.0]]),
            ("different lengths", [[1.0], [1.0, 0.0]]),
            ("both empty", [[], []]),
            ("two real texts", [vector("login page"), vector("page for the login")]),
        ],
        embeddings.cosine_similarity,
    )
    group.add("sample_documents", [("all", [])], lambda: ingest.SAMPLE_DOCS, "What ingest-rag stores, in order.")
    return group


FENCE = "`" * 3
TEXTS = [
    ("three backticks", f"{FENCE}js\ncode\n{FENCE}"),
    ("two backticks stay", "``code``"),
    ("seven backticks", "`" * 7),
    ("card marker", f"{FENCE}json:teamflow-approval\n{{}}\n{FENCE}"),
    ("card marker in capitals", "JSON:TeamFlow-card json:GENERATIVE-ui"),
    ("card marker split by an invisible character", "json:team\u200bflow-approval"),
    ("card marker inside a card marker", "json:teamjson:teamflow-flow-x"),
    ("long s and Kelvin sign", "j\u017fon:teamflow-x json:teamflow\u212a-"),
    ("text direction characters", "abc\u202edef\u202c \u2066x\u2069"),
    ("language tags and variation selectors", "a\U000e0041\U000e007f b\U000e0100 c\ufe0f"),
    ("Hangul and Khmer fillers", "a\u115f\u1160\u3164\uffa0b\u17b4\u17b5c\u180e\u034fd"),
    ("soft hyphen", "co\u00adoperate"),
]


def text_safety_group():
    group = Group("text-safety", 4, "backend/agents/untrusted_text.py")
    cases = ONE + [(name, [text]) for name, text in TEXTS]
    cases.append(("very long", [Repeat(f"{FENCE}json:teamflow-x\u200b é🚀\n", 5000)]))
    group.add("strip_invisible_unicode", cases, strip_invisible_unicode)
    group.add("strip_card_markers", cases, strip_card_markers)
    group.add("neutralize_untrusted_markdown", cases + [("nothing given", [None])], neutralize_untrusted_markdown)
    return group


LETTERS = "a1B2c3D4e5F6g7H8i9J0"
SECRETS = [
    ("GitHub token", Split("token gh", "p_", LETTERS, " end")),
    ("GitHub fine-grained token", Split("github", "_pat_", LETTERS)),
    ("GitLab token", Split("gl", "pat-", LETTERS)),
    ("Slack token", Split("xo", "xb-", LETTERS)),
    ("Stripe live key", Split("sk", "_live_", LETTERS)),
    ("webhook secret", Split("wh", "sec_", LETTERS)),
    ("too short", Split("gh", "p_", "abc")),
    ("letter before it", Split("xgh", "p_", LETTERS)),
    ("accented letter before it", Split("égh", "p_", LETTERS)),
    ("accented letters inside", Split("gh", "p_", "éàüöñçéàüöñç")),
    ("Google key", Split("AI", "za", "SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p")),
    ("AWS key", Split("AK", "IA", "ABCDEFGH12345678")),
    ("AWS key with one letter more", Split("AK", "IA", "ABCDEFGH123456789")),
    ("JSON web token", Split("ey", "JhbGciOiJI", ".", "eyJzdWIiOiIx", ".", "c2lnbmF0dXJl")),
    ("private key", Split("-----BEGIN RSA PRIV", "ATE KEY-----\nabc\ndef\n-----END RSA PRIV", "ATE KEY----- after")),
    ("private key without an end", Split("-----BEGIN PRIV", "ATE KEY-----\nabc")),
    ("address with a password", Split("see postgres://user", ":", "hunter22", "@db.example.test/x")),
    ("address without a password", "see https://example.test/a@b"),
    ("bearer token", Split("Authorization: Bea", "rer ", "abcdefghijklmnopqrstuvwxyz")),
    ("password with a digit", Split("pass", "word: ", "horse-battery-9")),
    ("password without a digit", Split("pass", "word: ", "horse-battery")),
    ("password in quotes", Split('"api', '_key": "', 'abcd1234efgh"')),
    ("password is", Split("The pass", "word is ", "Summer2026!")),
    ("password in French", Split("Mot de ", "passe : ", "soleil-2026")),
    ("Arabic digits count as digits", Split("pass", "word: ", "horse-battery-٩")),
    ("no-break space after the colon", Split("pass", "word:\u00a0", "horse-battery-9")),
    ("hidden by an invisible character", Split("gh", "p_a1B2c3\u200bD4e5F6g7H8i9J0")),
    ("two at once", Split("pass", "word=", "first-1234", " and gh", "p_", LETTERS)),
    ("nothing secret", "The password field needs a label"),
]


def secret_scan_group():
    group = Group("secret-scan", 4, "backend/agents/secret_scan.py, git_service.sanitize_sensitive_data")
    cases = ONE + [(name, [text]) for name, text in SECRETS]
    cases.append(("very long with one at the end", [Split(Repeat("nothing here. ", 5000), "gh", "p_", LETTERS)]))
    known = [
        ("known value", ["the value is blue-horse", ["blue-horse"]]),
        ("known value split by an invisible character", ["blue-\u200bhorse", ["blue-horse"]]),
        ("longest known value first", ["abc abcdef", ["abc", "abcdef"]]),
        ("empty known value", ["text", ["", "zzz"]]),
        ("known value with pattern characters", ["cost a.b*c now a+b", ["a.b*c"]]),
    ]
    group.add("contains_secret", cases + known, lambda text, values=(): contains_secret(text, tuple(values)))
    group.add("remove_secrets", cases + known, lambda text, values=(): remove_secrets(text, tuple(values)))
    urls = [
        ("nothing given", [None]),
        ("token in an address", [Split("https://x-access-token", ":", "abc123def", "@github.com/o/r.git")]),
        ("user in an address", [Split("https://someone", "@github.com/o/r.git")]),
        ("another host stays", ["https://someone@example.test/o/r.git"]),
        ("basic header", [Split("AUTHORIZATION: ba", "sic ", "eC1hY2Nlc3M6YWJj")]),
        ("a number", [42]),
    ]
    with override_settings(GITHUB_WEB_URL="https://github.com"):
        group.add(
            "sanitize_sensitive_data", cases + urls, sanitize_sensitive_data,
            "Used on Git and GitHub output. GITHUB_WEB_URL is https://github.com, no platform token is set.",
        )
    return group


KEY = "parity integration key é"


def encryption_group():
    group = Group("encryption", 4, "backend/integrations/models.py")

    def encrypt(plaintext, key, iv_hex):
        with override_settings(INTEGRATION_ENCRYPTION_KEY=key), \
                mock.patch.object(integrations.os, "urandom", lambda size: bytes.fromhex(iv_hex)):
            return integrations.encrypt_integration_secret(plaintext)

    def decrypt(stored, key):
        with override_settings(INTEGRATION_ENCRYPTION_KEY=key):
            return integrations.decrypt_integration_secret(stored)

    iv = "000102030405060708090a0b"
    cases = [(name, [text, KEY, iv]) for name, text in ODD_TEXTS]
    cases += [
        ("already encrypted", ["enc:v1:a.b.c", KEY, iv]),
        ("very long", [Repeat("é🚀x", 20000), KEY, iv]),
        ("another key", ["value", "another key", iv]),
        ("another iv", ["value", KEY, "ffeeddccbbaa998877665544"]),
    ]
    group.add(
        "encrypt_integration_secret", cases, encrypt,
        "Arguments: text, INTEGRATION_ENCRYPTION_KEY, and the 12 random bytes in hex, fixed here so the result is too.",
    )
    good = encrypt("a value é", KEY, iv)
    head, tag, text = good.split(".")
    group.add(
        "decrypt_integration_secret",
        [
            ("round trip", [good, KEY]),
            ("round trip of an emoji", [encrypt("🚀", KEY, iv), KEY]),
            ("empty", ["", KEY]),
            ("plain text stays", ["not encrypted", KEY]),
            ("two parts only", ["enc:v1:a.b", KEY]),
            ("short iv", [f"enc:v1:AAEC.{tag}.{text}", KEY]),
        ],
        decrypt,
    )

    def refuses(stored, key):
        try:
            decrypt(stored, key)
        except Exception:
            return True
        return False

    group.add(
        "decrypt_refuses",
        [
            ("wrong key", [good, "another key"]),
            ("changed text", [f"{head}.{tag}.{'A' if text[0] != 'A' else 'B'}{text[1:]}", KEY]),
            ("changed tag", [f"{head}.{'A' if tag[0] != 'A' else 'B'}{tag[1:]}.{text}", KEY]),
            ("right key", [good, KEY]),
        ],
        refuses,
        "True when decrypting raises an error. Its text may differ.",
    )
    return group


BODIES = [
    ("empty", ""),
    ("JSON", '{"status":"success"}'),
    ("accents and emoji", '{"logs":"déployé 🚀"}'),
    ("line ends are kept", "a\r\nb\n"),
    ("very long", Repeat("déploiement ", 10000)),
]


def signatures_group():
    group = Group("signatures", 4, "deployments/providers.py, integrations/views.py, agents/bot_relay.py")

    def with_secret(secret, function, *arguments):
        with override_settings(DEPLOY_HOOK_SECRET=secret):
            return function(*arguments)

    def sign(body, secret):
        return with_secret(secret, providers.sign_payload, body.encode())

    def verify(body, signature, secret):
        return with_secret(secret, providers.verify_signature, body.encode(), signature)

    secret = "parity hook é"
    group.add("sign_payload", [(name, [body, secret]) for name, body in BODIES], sign, "The header X-TeamFlow-Signature.")
    good = sign("body", secret)
    group.add(
        "verify_signature",
        [
            ("right", ["body", good, secret]),
            ("right with spaces around", ["body", f" {good} ", secret]),
            ("in capitals", ["body", good.upper(), secret]),
            ("without sha256=", ["body", good[7:], secret]),
            ("other body", ["body ", good, secret]),
            ("other secret", ["body", good, "other"]),
            ("no signature", ["body", "", secret]),
            ("no secret set", ["body", good, ""]),
        ],
        verify,
    )

    def slack(body, timestamp, signature, signing_secret, now):
        request = SimpleNamespace(
            headers={"X-Slack-Request-Timestamp": timestamp, "X-Slack-Signature": signature}, body=body.encode(),
        )
        with override_settings(SLACK_SIGNING_SECRET=signing_secret), \
                mock.patch("integrations.views.time.time", lambda: now):
            return has_valid_slack_signature(request)

    now = 1767323045
    header = "v0=" + "0" * 64
    def right(body, at):
        return "v0=" + hmac.new(secret.encode(), f"v0:{at}:{body}".encode(), hashlib.sha256).hexdigest()

    group.add(
        "has_valid_slack_signature",
        [
            ("right", ["body é", str(now), right("body é", now), secret, now]),
            ("300 seconds old", ["body", str(now - 300), right("body", now - 300), secret, now]),
            ("301 seconds old", ["body", str(now - 301), right("body", now - 301), secret, now]),
            ("from the future", ["body", str(now + 301), right("body", now + 301), secret, now]),
            ("wrong", ["body", str(now), header, secret, now]),
            ("time is not a number", ["body", "yesterday", header, secret, now]),
            ("no signature", ["body", str(now), "", secret, now]),
            ("no secret set", ["body", str(now), right("body", now), "", now]),
        ],
        slack,
        "Arguments: body, time header, signature header, SLACK_SIGNING_SECRET, the present time in seconds.",
    )
    group.add(
        "ticket_content_hash",
        [(name, [text, text]) for name, text in ODD_TEXTS] + [("quotes and slashes", ['a "b" \\ /', "line\nline\ttab\x01"])],
        ticket_content_hash,
        "The fingerprint a bot sender confirms.",
    )
    group.add(
        "canonical_json",
        [
            ("sorted keys", [{"b": 1, "a": [True, None, 1.5]}]),
            ("letters outside ASCII", [{"name": "é 🚀 部署", "line": "a\n\"b\" / \u2028\x7f"}]),
        ],
        lambda value: json.dumps(value, separators=(",", ":"), sort_keys=True),
        "The body sent to a deploy hook: sorted keys, no spaces, everything outside ASCII as \\uXXXX.",
    )
    return group


GROUPS = [embeddings_group, text_safety_group, secret_scan_group, encryption_group, signatures_group]
