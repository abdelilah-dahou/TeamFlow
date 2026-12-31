"""Shared by the exporters: how a case is written down."""

import contextlib
import hashlib
from datetime import datetime, timezone
from unittest import mock

FROZEN = datetime(2026, 1, 2, 3, 4, 5, tzinfo=timezone.utc)
LONG_OUTPUT = 4000


class Group:
    """One data file. `step` is the migration step that ports these functions."""

    def __init__(self, name, step, source):
        self.name = name
        self.data = {"group": name, "step": step, "source": source, "functions": {}}

    def add(self, function, cases, call, about="", step=None):
        """Runs `call(*arguments)` for each (case name, arguments) and keeps the answer or the error."""
        entry = self.data["functions"].setdefault(
            function, {"step": step or self.data["step"], "about": about, "cases": []})
        seen = {case["name"] for case in entry["cases"]}
        for name, arguments in cases:
            if name in seen:
                raise ValueError(f"{self.name}/{function}: two cases are called {name!r}")
            seen.add(name)
            case = {"name": name, "args": [pack_input(value) for value in arguments]}
            given = [unpack(value) for value in arguments]
            try:
                result = call(*given)
                # An unchanged text is written as "the same as the first argument".
                same = isinstance(result, str) and result != "" and given and result == given[0]
                case["result"] = {"$same": True} if same else pack_output(result)
            except Exception as error:  # the error is the expected answer of this case
                case["error"] = str(error) or type(error).__name__
            entry["cases"].append(case)


class Repeat:
    """Long input, written as {"$repeat": [text, count]}."""

    def __init__(self, text, count):
        self.text, self.count = text, count


class Split:
    """Text that looks like a secret, written in pieces so no secret scanner mistakes it for a real one."""

    def __init__(self, *parts):
        self.parts = parts


def unpack(value):
    if isinstance(value, Repeat):
        return value.text * value.count
    if isinstance(value, Split):
        return "".join(unpack(part) for part in value.parts)
    if isinstance(value, dict):
        return {key: unpack(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [unpack(item) for item in value]
    return value


def pack_input(value):
    if isinstance(value, Repeat):
        return {"$repeat": [value.text, value.count]}
    if isinstance(value, Split):
        return {"$join": [pack_input(part) for part in value.parts]}
    if isinstance(value, dict):
        return {key: pack_input(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [pack_input(item) for item in value]
    return value


def looks_like_vector(value):
    return isinstance(value, list) and len(value) > 100 and all(isinstance(item, float) for item in value)


def pack_output(value):
    if isinstance(value, bytes):
        value = value.decode("utf-8")
    if isinstance(value, str) and len(value) > LONG_OUTPUT:
        digest = hashlib.sha256(value.encode("utf-8")).hexdigest()
        # `length` counts characters as Python does: an emoji is one, not two.
        return {"$sha256": digest, "length": len(value), "start": value[:200], "end": value[-200:]}
    if looks_like_vector(value):
        return {"$sparse": {str(i): number for i, number in enumerate(value) if number}, "length": len(value)}
    if isinstance(value, dict):
        return {str(key): pack_output(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [pack_output(item) for item in value]
    if isinstance(value, (set, frozenset)):
        return sorted(value)
    return value


@contextlib.contextmanager
def patched(module, **names):
    """Replaces several names of one module at once."""
    with contextlib.ExitStack() as stack:
        for name, value in names.items():
            stack.enter_context(mock.patch.object(module, name, value))
        yield


# Texts that go wrong most easily when Python is ported to JavaScript. Used by several groups.
ODD_TEXTS = [
    ("empty", ""),
    ("only spaces", " \t\n "),
    ("plain words", "Build the login page for the web app"),
    ("same word twice", "deploy Deploy DEPLOY"),
    ("digits and underscore", "user_id 42 v2_final 007"),
    ("accents", "Déploiement de l’équipe à Paris, déjà prêt"),
    ("accents as separate marks", "De\u0301ploiement pre\u0302t"),
    ("Turkish capital dotted I", "İstanbul IĞDIR ılık"),
    ("final sigma", "ΟΔΥΣΣΕΥΣ ΣΑΣ"),
    ("sharp s and ligature", "Straße ﬁle ẞ"),
    ("Chinese and Japanese", "部署 登录页面 ログイン ページ"),
    ("Arabic", "بناء صفحة الدخول ١٢٣"),
    ("Hindi with vowel signs", "नमस्ते दुनिया"),
    ("Korean", "로그인 페이지"),
    ("number-like characters", "½ Ⅷ ² ① ৩ x²"),
    ("emoji", "ship it 🚀 now 👩‍💻 ok"),
    ("letters outside the basic plane", "𝒳 𐐀𐐨 𠮷野家"),
    ("zero-width characters", "pass\u200bword zero\u200dwidth \ufeffbom"),
    ("Windows line ends", "first line\r\nsecond line\r\n"),
    ("odd line separators", "a\u2028b\u2029c\x0bd\x0ce\x85f"),
    ("one letter", "a"),
    ("no word at all", "!!! --- ???"),
]
