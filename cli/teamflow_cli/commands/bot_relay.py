"""teamflow bot-relay: carry tickets to the Orca bots on this computer, and their answers back."""

from __future__ import annotations

import os
from datetime import datetime
from pathlib import Path
from typing import Annotated, Optional

import typer
from filelock import FileLock, Timeout

from ..bot_relay import Relay, RelayApi, State, read_settings
from ..config import config_dir
from ..errors import CliError
from ..orca import Orca, PracticeBot, find_orca, require_own_terminal


def _log(message: str) -> None:
    typer.echo(f"{datetime.now():%H:%M:%S} {message}")


def bot_relay(
    env_file: Annotated[
        Optional[Path],
        typer.Option("--env-file", help="The relay's settings. Defaults to bot-relay.env in the CLI's folder."),
    ] = None,
    practice: Annotated[
        bool, typer.Option("--practice", help="Answer tickets with a fixed text instead of messaging a bot.")
    ] = False,
) -> None:
    """Relay tickets between TeamFlow and the Orca bots on this computer. Off until it is set up."""
    path = env_file or config_dir() / "bot-relay.env"
    settings = read_settings(path)
    if practice:
        line = PracticeBot()
    else:
        require_own_terminal(os.environ)
        line = Orca(find_orca(settings.orca_cli))

    state_path = path.with_suffix(".practice.json" if practice else ".state.json")
    try:
        with FileLock(str(path.with_suffix(".lock")), timeout=0):
            state = State(state_path)
            Relay(RelayApi(settings, state.relay_id), line, state, _log).run()
    except Timeout as exc:
        raise CliError("The relay is already running on this computer.") from exc
    except KeyboardInterrupt:
        _log("The relay has stopped.")
