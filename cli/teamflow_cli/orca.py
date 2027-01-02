"""Asking an Orca bot a question, and reading its replies, from a process that is not a chat.

Orca only accepts mail from someone it can answer. A plain process has no address and is refused,
but a process in an Orca terminal has one (ORCA_TERMINAL_HANDLE). That address ends with the
terminal, so the relay also opens a Run: replies go to the Run's mailbox, which outlives the
terminal, and a restarted relay finds them there.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import uuid
from dataclasses import dataclass
from typing import Any, Mapping, Optional

from .errors import CliError

COMMAND_TIMEOUT = 60
INBOX_LIMIT = 200
MAX_INBOX_LIMIT = 2000


class NotDelivered(Exception):
    """The bot did not get the message, or nobody can tell. The text is shown on the ticket."""


@dataclass(frozen=True)
class Reply:
    id: str
    question_id: str
    body: str
    sequence: int = 0


def find_orca(configured: str = "") -> str:
    # The .cmd wrapper goes through a shell, so only the program itself will do.
    path = configured or shutil.which("orca.exe" if os.name == "nt" else "orca")
    if not path or path.lower().endswith((".cmd", ".bat")):
        raise CliError("The Orca command line was not found. Set ORCA_CLI to the full path of orca.exe.")
    return path


def require_own_terminal(environ: Mapping[str, str]) -> None:
    """A chat's terminal has an address too, but its mail belongs to that chat."""
    if environ.get("ORCA_AGENT_SESSION_ID"):
        raise CliError("Start the relay in an Orca terminal of its own, not from an agent's chat.")
    if not environ.get("ORCA_TERMINAL_HANDLE"):
        raise CliError("Start the relay in a terminal inside Orca. Bots cannot answer a process outside it.")


class Orca:
    def __init__(self, program: str):
        self._program = program
        self._run_id = ""

    def _call(self, *arguments: str, body: Optional[str] = None) -> dict[str, Any]:
        """Run one command without a shell. Raises ValueError when the outcome is unknown."""
        try:
            done = subprocess.run(
                [self._program, *arguments, "--json"],
                input=body or "",
                capture_output=True,
                encoding="utf-8",
                errors="replace",
                timeout=COMMAND_TIMEOUT,
            )
            answer = json.loads(done.stdout)
        except subprocess.TimeoutExpired as exc:
            raise ValueError("Orca did not answer in time.") from exc
        except OSError as exc:
            raise CliError(f"The Orca command line could not be started: {exc}") from exc
        if not isinstance(answer, dict):
            raise ValueError("Orca gave an unexpected answer.")
        return answer

    def _result(self, *arguments: str) -> dict[str, Any]:
        answer = self._call(*arguments)
        if not answer.get("ok"):
            raise ValueError(f"Orca refused: {_error_code(answer)}")
        return answer["result"]

    def open_mailbox(self, run_id: str) -> str:
        """Continue with the Run of an earlier start, or open one. Returns its id."""
        try:
            if run_id:
                answer = self._call("orchestration", "run-use", "--id", run_id)
                if answer.get("ok"):
                    self._run_id = run_id
                    return run_id
                if _error_code(answer) != "run_not_found":
                    raise ValueError(f"Orca refused: {_error_code(answer)}")
            run_id = self._result("orchestration", "run-create", "--objective", "TeamFlow bot relay")["runId"]
        except (ValueError, KeyError) as exc:
            raise CliError(f"Orca did not open a mailbox for the relay. {exc}") from exc
        self._run_id = run_id
        return run_id

    def _bot_id(self, name: str) -> str:
        try:
            bots = [bot for bot in self._result("bot", "list")["bots"] if bot["name"] == name]
        except (ValueError, KeyError) as exc:
            raise NotDelivered("Orca did not list its bots.") from exc
        if len(bots) != 1:
            raise NotDelivered(f"Orca has {len(bots)} bots named {name}; the relay needs exactly one.")
        if bots[0].get("paused"):
            raise NotDelivered(f"The bot {name} is paused in Orca.")
        return bots[0]["id"]

    def address(self, name: str) -> list[str]:
        # The id keeps the message with this bot even if two are renamed in between.
        return ["--to", f"bot:{self._bot_id(name)}", "--chat", "new"]

    def ask(self, name: str, subject: str, body: str, request_id: str) -> str:
        """Put a question to the bot in a new chat of its own. Returns the message's id."""
        arguments = [
            "orchestration", "send", *self.address(name), "--type", "question",
            "--subject", subject, "--body-file", "-", "--retry-request", request_id,
        ]
        for _ in range(2):
            try:
                answer = self._call(*arguments, body=body)
            except ValueError:
                # Orca replays the result of a request id it has seen, so asking again sends nothing twice.
                continue
            if answer.get("ok"):
                return answer["result"]["messageId"]
            raise NotDelivered(f"Orca refused the message ({_error_code(answer)}).")
        raise NotDelivered("Orca did not confirm the message. Look at the bot's chats before sending again.")

    def replies(self, after_sequence: int = 0) -> list[Reply]:
        """Replies in the relay's mailbox, oldest first. Reading marks nothing as read."""
        limit = INBOX_LIMIT
        mailbox = f"run:{self._run_id}"
        while True:
            messages = self._result(
                "orchestration", "inbox", "--terminal", mailbox, "--full", "--limit", str(limit)
            )["messages"]
            if len(messages) < limit or limit >= MAX_INBOX_LIMIT:
                break
            oldest_seq = min(message["sequence"] for message in messages)
            if after_sequence > 0 and oldest_seq <= after_sequence + 1:
                break
            limit = min(limit * 2, MAX_INBOX_LIMIT)
        return [
            Reply(message["id"], message["thread_id"], message.get("body") or "", message["sequence"])
            for message in sorted(messages, key=lambda message: message["sequence"])
            if message.get("thread_id")
            and message.get("to_handle") == mailbox
            and message["sequence"] > after_sequence
        ]


def _error_code(answer: dict[str, Any]) -> str:
    error = answer.get("error")
    return str(error.get("code", "unknown")) if isinstance(error, dict) else "unknown"


class PracticeBot:
    """Stands in for Orca to try the whole path. It messages nobody."""

    def __init__(self) -> None:
        self._replies: list[Reply] = []

    def open_mailbox(self, run_id: str) -> str:
        # New at every start, like the replies: they are numbered from 1 again.
        return f"practice-{uuid.uuid4()}"

    def ask(self, name: str, subject: str, body: str, request_id: str) -> str:
        question_id = f"practice-{request_id}"
        text = f"Practice answer for {name} ({subject}). The relay works. No bot was messaged."
        self._replies.append(Reply(f"{question_id}-reply", question_id, text, len(self._replies) + 1))
        return question_id

    def replies(self, after_sequence: int = 0) -> list[Reply]:
        return [reply for reply in self._replies if reply.sequence > after_sequence]
