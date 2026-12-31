"""Step 13: what is sent to a deploy hook, and signed reports coming back."""

import json
from datetime import timedelta
from types import SimpleNamespace
from unittest import mock

import requests
from deployments import providers, services, views
from deployments.models import Deployment
from django.http import Http404
from django.test import RequestFactory, override_settings
from projects.models import Project

from common import FROZEN, Group, Repeat, Split, patched

SECRET = "parity-hook"
FIELDS = ("status", "commit_sha", "branch", "logs", "duration_seconds")


def describe(deployment):
    after = {name: getattr(deployment, name) for name in FIELDS}
    return {**after, "finished": deployment.finished_at is not None}


def callback(body, signature, secret, before):
    """`before` is the deployment with id 41; started_ago is in seconds."""
    before = dict(before)
    started = FROZEN - timedelta(seconds=before.pop("started_ago", 90))
    deployment = Deployment(id=41, started_at=started, environment="staging", branch="main", **before)
    deployment.save = lambda **_: None

    def find(_rows, pk):
        if str(pk) != "41":
            raise Http404
        return deployment

    if signature == "right":
        with override_settings(DEPLOY_HOOK_SECRET=secret):
            signature = providers.sign_payload(body.encode())
    request = RequestFactory().post("/x", data=body.encode(), content_type="application/json",
                                    HTTP_X_TEAMFLOW_SIGNATURE=signature)
    with override_settings(DEPLOY_HOOK_SECRET=secret), patched(views, get_object_or_404=find), \
            mock.patch.object(services.timezone, "now", lambda: FROZEN):
        action = views.DeploymentViewSet.provider_callback
        answer = views.DeploymentViewSet.as_view({"post": "provider_callback"}, **action.kwargs)(request, pk="41")
    return {"status": answer.status_code, "body": answer.data, "deployment": describe(deployment)}


RUNNING = {"status": "in_progress", "commit_sha": "", "logs": "start\n"}


def callback_cases():
    def case(name, payload, before=RUNNING):
        return name, [json.dumps(payload, ensure_ascii=False), "right", SECRET, before]

    cases = [case(f"reports {state}", {"status": state}) for state in Deployment.Status.values]
    cases += [
        case(f"already {state}", {"status": "success"}, {**RUNNING, "status": state}) for state in Deployment.Status.values
    ]
    cases += [
        case("unknown status", {"status": "exploded"}), case("status with quotes", {"status": "it's \"x\"\n é"}),
        case("status with spaces", {"status": " success "}), case("status in capitals", {"status": "SUCCESS"}),
        case("no status", {}), case("status null", {"status": None}), case("status is a number", {"status": 5}),
        case("status true", {"status": True}),
        case("commit and logs", {"status": "success", "commit_sha": "a" * 40, "logs": " built \n"}),
        case("long commit", {"status": "success", "commit_sha": "b" * 60}),
        case("commit null", {"status": "success", "commit_sha": None}, {**RUNNING, "commit_sha": "c" * 7}),
        case("logs are a list", {"status": "in_progress", "logs": ["a", 1, None, True]}),
        case("logs in other languages", {"status": "in_progress", "logs": "déployé 部署 🚀"}),
        case("finished in the past", {"status": "failed"}, {**RUNNING, "started_ago": 90.9}),
        case("clock went back", {"status": "failed"}, {**RUNNING, "started_ago": -5}),
    ]
    long = Split('{"status":"in_progress","logs":"', Repeat("🚀", 20001), '"}')
    cases.append(("logs too long, counted in whole emoji", [long, "right", SECRET, RUNNING]))
    body = '{"status":"success"}'
    cases += [
        ("wrong signature", [body, "sha256=" + "0" * 64, SECRET, RUNNING]),
        ("no signature", [body, "", SECRET, RUNNING]),
        ("no secret set", [body, "right", "", RUNNING]),
        ("not JSON", ["hello", "right", SECRET, RUNNING]),
        ("empty body", ["", "right", SECRET, RUNNING]),
        ("a list", ["[]", "right", SECRET, RUNNING]),
    ]
    return cases


def start(request, reply, settings):
    """reply: {"status", "text"} or {"fails": name of the requests error}."""
    sent = []

    def post(url, data, headers, timeout):
        sent.append({"url": url, "body": data.decode(), "headers": headers, "timeout": timeout})
        if "fails" in reply:
            raise getattr(requests, reply["fails"])("no route")
        return SimpleNamespace(status_code=reply["status"], text=reply.get("text", ""))

    project = Project(id=3, name=request["project"], github_repo=request.get("github_repo", ""))
    created = {}

    def create(**values):
        values.pop("triggered_by")
        created["row"] = Deployment(id=41, started_at=FROZEN, **values)
        created["row"].save = lambda **_: None
        return created["row"]

    with override_settings(DEPLOY_HOOK_URLS={"staging": settings.get("hook", "")}, DEPLOY_HOOK_SECRET=settings.get("secret", ""),
                           DEPLOY_CALLBACK_BASE_URL=settings.get("callback", ""), DEPLOY_HOOK_TIMEOUT_SECONDS=15), \
            mock.patch.object(providers.requests, "post", post), \
            mock.patch.object(Deployment, "objects", SimpleNamespace(create=create)), \
            mock.patch.object(services.timezone, "now", lambda: FROZEN):
        try:
            services.start_deployment(
                project=project, environment=request.get("environment", "staging"), branch=request.get("branch", "main"),
                commit_sha=request.get("commit_sha", ""), actor=SimpleNamespace(**request["actor"]), organization=None,
                action=request.get("action", "deploy"))
        except providers.DeploymentProviderNotConfigured as error:
            return {"refused": str(error), "sent": sent, "deployment": None}
    return {"refused": None, "sent": sent, "deployment": describe(created["row"])}


def deployments_group():
    group = Group("deployments", 13, "backend/deployments/providers.py, services.py, views.py")
    group.add(
        "provider_callback", callback_cases(), callback,
        "Arguments: raw body, X-TeamFlow-Signature ('right' means: sign the body yourself), DEPLOY_HOOK_SECRET, the deployment "
        "before (started 90 seconds ago unless said). The time is 2026-01-02 03:04:05 UTC.",
    )
    owner = {"name": "Parity Owner", "email": "o@example.test"}
    ready = {"hook": " https://hook.example.test/x ", "secret": SECRET, "callback": "https://api.example.test/"}
    base = {"project": "Shop", "github_repo": "parity-owner/shop", "actor": owner}
    ok = {"status": 202, "text": "queued"}
    group.add(
        "start_deployment",
        [
            ("accepted", [base, ok, ready]),
            ("with a commit", [{**base, "commit_sha": "a" * 40, "branch": "release"}, ok, ready]),
            ("rollback", [{**base, "action": "rollback", "commit_sha": "abc1234"}, ok, ready]),
            ("other languages in the name", [{**base, "project": "Vélo 部署 🚀 \"x\" \\"}, ok, ready]),
            ("no secret: no signature", [base, ok, {**ready, "secret": ""}]),
            ("no callback address", [base, ok, {**ready, "callback": ""}]),
            ("no branch", [{**base, "branch": ""}, ok, ready]),
            ("person without a name", [{**base, "actor": {"name": "", "email": "o@example.test"}}, ok, ready]),
            ("nobody", [{**base, "actor": {"name": "", "email": ""}}, ok, ready]),
            ("refused", [base, {"status": 500, "text": " broken é "}, ready]),
            ("refused with a long text", [base, {"status": 400, "text": Repeat("🚀", 600)}, ready]),
            ("redirect counts as refused", [base, {"status": 302}, ready]),
            ("does not answer in time", [base, {"fails": "Timeout"}, ready]),
            ("cannot be reached", [base, {"fails": "ConnectionError"}, ready]),
            ("no hook", [base, ok, {}]),
            ("hook of another environment", [{**base, "environment": "production"}, ok, ready]),
        ],
        start,
        "Arguments: what was asked, what the hook answers, the settings. The deployment gets id 41 in project 3.",
    )

    def callback_url(base_url, number):
        with override_settings(DEPLOY_CALLBACK_BASE_URL=base_url):
            return providers.callback_url_for(number)

    group.add("callback_url_for", [("usual", ["https://a.test", 41]), ("slashes", ["https://a.test//", 41]), ("none", ["", 41])],
              callback_url)
    return group


GROUPS = [deployments_group]
