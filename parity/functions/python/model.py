"""Step 5: which provider is asked, in which order, how often, and what is said when it fails."""

import asyncio
import sys
from types import ModuleType, SimpleNamespace
from unittest import mock

from agents import llm, ollama_service
from django.test import override_settings

from common import Group, Repeat

GEMINI_KEY = "gemini-key-for-parity"
OPENAI_KEY = "openai-key-for-parity"


class ProviderError(Exception):
    pass


def answer_or_raise(script, name, calls):
    """Next scripted answer of a provider: {"text"}, {"error"} or {"timeout"}."""
    calls.append(name)
    step = script[name].pop(0)
    if "timeout" in step:
        raise TimeoutError(step["timeout"])
    if "error" in step:
        raise ProviderError(step["error"])
    return step


def fake_gemini(script, calls):
    module = ModuleType("google.antigravity")

    class Agent:
        def __init__(self, config):
            self.config = config

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def chat(self, _prompt):
            step = answer_or_raise(script, "gemini", calls)

            async def text():
                return step["text"]

            usage = step.get("usage")
            counts = usage and SimpleNamespace(
                prompt_token_count=usage[0], candidates_token_count=usage[1], total_token_count=usage[2])
            return SimpleNamespace(text=text, usage_metadata=counts)

    module.Agent = Agent
    module.LocalAgentConfig = lambda **values: values
    module.CapabilitiesConfig = lambda **values: values
    module.AgentBehavior = SimpleNamespace(MINIMAL="minimal")
    return module


def fake_requests(script, calls):
    """Ollama's two addresses. `up` answers /api/tags; each `http` step answers /api/generate."""

    def get(*_, **__):
        if not script.get("ollama_up", True):
            raise ConnectionError("refused")
        return SimpleNamespace(status_code=200)

    def post(*_, **__):
        step = answer_or_raise(script, "ollama", calls)
        return SimpleNamespace(status_code=step.get("status", 200), text="", json=lambda: {"response": step.get("text", "")})

    return SimpleNamespace(get=get, post=post)


def fake_openai(script, calls):
    module = ModuleType("langchain_openai")

    class ChatOpenAI:
        def __init__(self, **_):
            pass

        def invoke(self, _messages):
            return SimpleNamespace(content=answer_or_raise(script, "openai", calls)["text"])

    module.ChatOpenAI = ChatOpenAI
    return module


def run_script(script):
    """Asks for a text while every provider follows the script; waits are noted, not waited."""
    script = {**script}
    calls, waits = [], []
    configured = {
        "GEMINI_API_KEY": GEMINI_KEY if "gemini" in script else "", "GEMINI_MODEL": "gemini-test",
        "OPENAI_API_KEY": OPENAI_KEY if "openai" in script else "", "OPENAI_MODEL": "openai-test",
        "OLLAMA_BASE_URL": "http://ollama.test" if "ollama" in script else "", "OLLAMA_MODEL": "ollama-test",
        "LLM_FIXTURE_DIR": "", "LLM_RECORD_DIR": "",
    }
    modules = {"google.antigravity": fake_gemini(script, calls), "langchain_openai": fake_openai(script, calls)}
    with override_settings(**configured), mock.patch.dict(sys.modules, modules), \
            mock.patch.object(ollama_service, "requests", fake_requests(script, calls)), \
            mock.patch.object(llm.time, "sleep", waits.append), \
            mock.patch.object(llm.random, "uniform", lambda low, _high: low):
        result = llm.generate_text_detailed("system", "user", timeout=script.get("timeout_s", 120))
        try:
            llm_error = None
            script_text = result.text if result.ok else None
            if not result.ok:
                raise llm.ModelUnavailable() if result.attempts == 0 else llm.ModelCallFailed(result.error)
        except llm.ModelUnavailable as error:
            llm_error = {"status": error.status_code, "detail": str(error.detail)}
        except llm.ModelCallFailed as error:
            llm_error = {"status": error.status_code, "detail": str(error.detail)}
    return {
        "text": script_text, "provider": result.provider, "model": result.model, "attempts": result.attempts,
        "error": result.error, "tokens": [result.prompt_tokens, result.output_tokens, result.total_tokens],
        "calls": calls, "waits": waits, "http_error": llm_error,
    }


OK = {"text": "hello"}
BUSY = {"error": "503 UNAVAILABLE: busy"}
WRONG = {"error": "400 bad request"}


def model_group():
    group = Group("model", 5, "backend/agents/llm.py, ollama_service.py")
    group.add(
        "generate_text",
        [
            ("nothing configured", [{}]),
            ("Gemini answers", [{"gemini": [{**OK, "usage": [10, 5, 15]}], "ollama": [OK], "openai": [OK]}]),
            ("Gemini without token counts", [{"gemini": [OK]}]),
            ("Gemini busy once", [{"gemini": [BUSY, OK]}]),
            ("Gemini busy twice", [{"gemini": [BUSY, BUSY, OK]}]),
            ("Gemini busy three times", [{"gemini": [BUSY, BUSY, BUSY]}]),
            ("Gemini refuses: no second try", [{"gemini": [WRONG]}]),
            ("Gemini refuses, Ollama answers", [{"gemini": [WRONG], "ollama": [OK], "openai": [OK]}]),
            ("Gemini and Ollama fail, OpenAI answers", [{"gemini": [WRONG], "ollama": [{"status": 500}], "openai": [OK]}]),
            ("Gemini times out", [{"gemini": [{"timeout": "slow"}, OK]}]),
            ("no time left for a second try", [{"gemini": [BUSY], "timeout_s": 0.4}]),
            ("Gemini answers with nothing", [{"gemini": [{"text": ""}], "openai": [OK]}]),
            ("Gemini answers with spaces", [{"gemini": [{"text": " \n "}]}]),
            ("Ollama trims its answer", [{"ollama": [{"text": "  hello \n"}]}]),
            ("Ollama off", [{"ollama": [], "ollama_up": False}]),
            ("Ollama off, OpenAI answers", [{"ollama": [], "ollama_up": False, "openai": [OK]}]),
            ("Ollama answers with nothing", [{"ollama": [{"text": ""}]}]),
            ("Ollama breaks: no second try and no reason", [{"ollama": [{"error": "timeout"}]}]),
            ("OpenAI busy once", [{"openai": [{"error": "429 rate limit"}, OK]}]),
            ("OpenAI refuses", [{"openai": [WRONG]}]),
            ("all three fail: the last reason counts", [{"gemini": [WRONG], "ollama": [{"status": 500}], "openai": [BUSY, BUSY, {"error": "last"}]}]),
            ("a key in the reason is hidden", [{"gemini": [{"error": f"bad key {GEMINI_KEY} é"}]}]),
            ("another provider's key too", [{"gemini": [{"error": f"bad {OPENAI_KEY}"}], "openai": [{"error": f"bad {GEMINI_KEY}"}]}]),
            ("very long answer", [{"gemini": [{"text": Repeat("réponse 🚀 ", 5000)}]}]),
        ],
        run_script,
        "Argument: what each configured provider answers, in turn. A provider that is not named is not configured; "
        "ollama_up false means its server does not respond. waits are the seconds before each new try with the random "
        "part set to 0 (it adds up to 0.3). http_error is what a request answers when there is no text. The keys are "
        f"{GEMINI_KEY} and {OPENAI_KEY}, the models gemini-test, ollama-test and openai-test.",
    )
    kinds = {"error": ProviderError, "timeout": TimeoutError, "async timeout": asyncio.TimeoutError}
    texts = ["503", "x5030x", "HTTP 429.", "error 500", "501", "RESOURCE_EXHAUSTED", "Internal thing", "aborted by user",
             "read timeout", "deadline_exceeded", "service unavailable", "invalid key", "", "é503", "404"]
    group.add(
        "is_transient_error",
        [(f"{kind}: {text or 'empty'}", [text, kind]) for kind in kinds for text in (texts if kind == "error" else ["", "x"])],
        lambda text, kind: llm._is_transient_error(text, kinds[kind]),
        "Whether a second try makes sense.",
    )

    def digest(system, user):
        import tempfile

        with tempfile.TemporaryDirectory() as folder, override_settings(LLM_FIXTURE_DIR=folder):
            return llm.generate_text_detailed(system, user).error.split()[2]

    group.add(
        "saved_answer_digest",
        [("usual", ["system", "user"]), ("empty", ["", ""]), ("other languages", ["é", "部署 🚀"]),
         ("very long", ["s", Repeat("é🚀", 20000)])],
        digest,
        "File name of a saved answer in LLM_FIXTURE_DIR, without .txt.",
    )
    return group


GROUPS = [model_group]
