"""Runs the Python functions on invented inputs and writes the answers to ../data/*.json.

Started by ../run.mjs inside the reference image: no network, no database, code mounted read-only.
"""

import json
import os
import pathlib
import sys

os.environ.update(
    SECRET_KEY="parity-export-only", DEBUG="False", ALLOWED_HOSTS="testserver", DATABASE_URL="sqlite:///:memory:",
    CORS_ALLOWED_ORIGINS="http://localhost:3000", CSRF_TRUSTED_ORIGINS="http://localhost:3000",
    REDIS_URL="", CELERY_BROKER_URL="memory://", WORKSPACE_ROOT="/tmp/parity-workspace",
    GIT_AUTHOR_NAME="Parity", GIT_AUTHOR_EMAIL="agents@example.invalid", AGENT_EMAIL_DOMAIN="agents.example.test",
    DJANGO_SETTINGS_MODULE="teamflow.settings",
)
HERE = pathlib.Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parents[2] / "backend")]

import django  # noqa: E402

django.setup()

import logging  # noqa: E402

logging.disable(logging.CRITICAL)

import agents_data  # noqa: E402
import billing  # noqa: E402
import code_data  # noqa: E402
import deployments_data  # noqa: E402
import model  # noqa: E402
import prompts  # noqa: E402
import safety  # noqa: E402

MODULES = [safety, agents_data, prompts, model, billing, deployments_data, code_data]


def plant():
    """A difference on purpose, to show that the check sees it: four backticks instead of three."""
    import re

    original = re.sub
    re.sub = lambda pattern, *rest, **named: original("`{4,}" if pattern == "`{3,}" else pattern, *rest, **named)


def main():
    if os.environ.get("PARITY_PLANT"):
        plant()
    target = pathlib.Path(sys.argv[1])
    for module in MODULES:
        for build in module.GROUPS:
            group = build()
            text = json.dumps(group.data, ensure_ascii=True, indent=1, sort_keys=False)
            (target / f"{group.name}.json").write_text(text + "\n", encoding="utf-8", newline="\n")
            print(f"{group.name}: {sum(len(f['cases']) for f in group.data['functions'].values())} cases")


main()
