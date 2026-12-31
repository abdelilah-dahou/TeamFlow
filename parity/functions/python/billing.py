"""Step 8: Stripe events, checkout and portal, without Stripe and without a database."""

import hashlib
import hmac
import json
from types import SimpleNamespace
from unittest import mock

from django.test import RequestFactory, override_settings
from organizations import views
from organizations.models import Organization
from teamflow import stripe_utils

from common import Group, Repeat, Split, patched, unpack

SECRET = "parity-webhook"
NOW = 1767323045
FIELDS = ("id", "stripe_customer_id", "stripe_subscription_id", "subscription_tier", "subscription_status")
START = {"id": 5, "stripe_customer_id": "cus_old", "stripe_subscription_id": "sub_1",
         "subscription_tier": "growth", "subscription_status": "active"}
NEW = {"id": 5, "stripe_customer_id": None, "stripe_subscription_id": None,
       "subscription_tier": "starter", "subscription_status": "active"}


class Workspaces:
    """Stands in for Organization.objects with one workspace."""

    def __init__(self, fields):
        self.row = Organization(**fields)
        self.saved = 0
        self.row.save = self.save

    def save(self, **_):
        self.saved += 1

    def get(self, **wanted):
        for name, value in wanted.items():
            if str(getattr(self.row, name)) != str(value):
                raise Organization.DoesNotExist
        return self.row


def signature(body, secret=SECRET, at=NOW):
    return f"t={at},v1=" + hmac.new(secret.encode(), f"{at}.{body}".encode(), hashlib.sha256).hexdigest()


def webhook(body, header, secret, workspace):
    store = Workspaces(workspace)
    extra = {"HTTP_STRIPE_SIGNATURE": header} if header is not None else {}
    request = RequestFactory().post("/api/billing/webhook/", data=body.encode(), content_type="application/json", **extra)
    with override_settings(STRIPE_WEBHOOK_SECRET=secret), mock.patch.object(Organization, "objects", store), \
            mock.patch("time.time", lambda: float(NOW)):
        answer = views.StripeWebhookView.as_view()(request)
    return {"status": answer.status_code, "body": answer.data, "workspace": {f: getattr(store.row, f) for f in FIELDS}}


def event(kind, **fields):
    return json.dumps({"id": "evt_1", "object": "event", "type": kind, "data": {"object": fields}}, ensure_ascii=False)


def webhook_cases():
    paid = {"customer": "cus_1", "subscription": "sub_1"}
    done = "checkout.session.completed"
    events = [
        ("checkout done", event(done, metadata={"org_id": "5", "tier": "enterprise"}, **paid), NEW),
        ("checkout done, number as id", event(done, metadata={"org_id": 5, "tier": "growth"}, **paid), NEW),
        ("the same event again changes nothing", event(done, metadata={"org_id": "5", "tier": "growth"}, **paid),
         {**START, "stripe_customer_id": "cus_1"}),
        ("checkout without a plan", event(done, metadata={"org_id": "5"}, **paid), NEW),
        ("checkout with an unknown plan", event(done, metadata={"org_id": "5", "tier": "gold"}, **paid), NEW),
        ("checkout with the free plan", event(done, metadata={"org_id": "5", "tier": "starter"}, **paid), NEW),
        ("checkout for an unknown workspace", event(done, metadata={"org_id": "99", "tier": "growth"}, **paid), NEW),
        ("checkout without a workspace", event(done, metadata={}, **paid), NEW),
        ("checkout with metadata null", event(done, metadata=None, **paid), NEW),
        ("checkout without customer", event(done, metadata={"org_id": "5", "tier": "growth"}), START),
        ("invoice paid", event("invoice.payment_succeeded", metadata={"org_id": "5", "tier": "growth"}, **paid), NEW),
        ("invoice paid without metadata", event("invoice.payment_succeeded", **paid), START),
        ("subscription deleted", event("customer.subscription.deleted", id="sub_1"), START),
        ("another subscription deleted", event("customer.subscription.deleted", id="sub_other"), START),
        ("unknown event", event("customer.created", id="cus_1"), START),
        ("other languages", event("customer.created", name="Société 部署 🚀"), START),
    ]
    states = ["active", "trialing", "past_due", "unpaid", "canceled", "incomplete_expired", "incomplete", "paused", None]
    events += [
        (f"subscription is {state}", event("customer.subscription.updated", id="sub_1", status=state), START)
        for state in states
    ]
    cases = [(name, [body, signature(body), SECRET, workspace]) for name, body, workspace in events]
    long = Split('{"type":"customer.created","data":{"object":{"name":"', Repeat("é🚀", 20000), '"}}}')
    cases.append(("very long", [long, signature(unpack(long)), SECRET, START]))
    body = event("customer.subscription.deleted", id="sub_1")
    good = signature(body)
    return cases + [
        ("no signature", [body, None, SECRET, START]),
        ("empty signature", [body, "", SECRET, START]),
        ("no secret set", [body, good, "", START]),
        ("wrong signature", [body, signature(body, "other"), SECRET, START]),
        ("signature of another body", [body, signature("{}"), SECRET, START]),
        ("signature is not one", [body, "hello", SECRET, START]),
        ("signature without a time", [body, good.split(",")[1], SECRET, START]),
        ("only an old scheme", [body, good.replace("v1=", "v0="), SECRET, START]),
        ("two signatures, the second right", [body, good.replace(",v1=", ",v1=" + "0" * 64 + ",v1="), SECRET, START]),
        ("300 seconds old", [body, signature(body, at=NOW - 300), SECRET, START]),
        ("301 seconds old", [body, signature(body, at=NOW - 301), SECRET, START]),
        ("from the future", [body, signature(body, at=NOW + 3600), SECRET, START]),
        ("body is not JSON", ["not json", signature("not json"), SECRET, START]),
        ("empty body", ["", signature(""), SECRET, START]),
    ]


ORIGINS = ["http://localhost:3000", "https://app.example.test/"]


def answer(function):
    """The result, or which of the known refusals it was."""
    try:
        return function()
    except (stripe_utils.InvalidRedirect, stripe_utils.BillingNotConfigured) as error:
        status = 400 if isinstance(error, stripe_utils.InvalidRedirect) else 503
        return {"status": status, "detail": str(error)}


def redirect(url):
    with override_settings(CORS_ALLOWED_ORIGINS=ORIGINS[:1], CSRF_TRUSTED_ORIGINS=ORIGINS[1:]):
        return answer(lambda: {"allowed": stripe_utils.validate_redirect_url(url)})


def with_stripe(mode, prices, workspace, action):
    """mode: "stripe", "mock" or "off". Returns the answer and what was sent to Stripe."""
    sent = []

    def record(name, reply):
        def create(**values):
            sent.append({"call": name, **values})
            return SimpleNamespace(**reply)
        return SimpleNamespace(create=create)

    client = SimpleNamespace(
        Customer=record("customers", {"id": "cus_new"}),
        checkout=SimpleNamespace(Session=record("checkout.sessions", {"id": "cs_1", "url": "https://stripe.test/cs_1"})),
        billing_portal=SimpleNamespace(Session=record("billing_portal.sessions", {"url": "https://stripe.test/portal"})),
    )
    org = SimpleNamespace(id=5, name="Parity é", stripe_customer_id=workspace, save=lambda **_: None)
    with override_settings(STRIPE_SECRET_KEY="parity" if mode == "stripe" else "", MOCK_BILLING_ENABLED=mode == "mock",
                           STRIPE_PRICES=prices, CORS_ALLOWED_ORIGINS=ORIGINS, CSRF_TRUSTED_ORIGINS=[]), \
            patched(stripe_utils, _stripe=lambda: client), \
            mock.patch("uuid.uuid4", lambda: SimpleNamespace(hex="0123456789abcdef0123456789abcdef")):
        result = answer(lambda: action(org))
    return {"answer": result, "sent": sent, "customer": org.stripe_customer_id}


def checkout(mode, prices, workspace, tier, success, cancel):
    return with_stripe(mode, prices, workspace, lambda org: stripe_utils.create_checkout_session(org, tier, success, cancel))


def portal(mode, workspace, back):
    return with_stripe(mode, {}, workspace, lambda org: stripe_utils.create_portal_session(org, back))


def stripe_group():
    group = Group("stripe", 8, "backend/organizations/views.py, teamflow/stripe_utils.py")
    group.add(
        "webhook", webhook_cases(), webhook,
        f"Arguments: raw body, Stripe-Signature header, STRIPE_WEBHOOK_SECRET, the workspace before. The time is {NOW}. "
        "The answer holds the workspace after.",
    )
    urls = ["http://localhost:3000/billing", "https://APP.example.test/x?a=1", "https://app.example.test", "", None,
            "/billing", "javascript:alert(1)", "http://localhost:3001/", "https://app.example.test.evil.test/",
            "https://app.example.test@evil.test/", "https://user@app.example.test/", "ftp://app.example.test/",
            "//app.example.test/x", "http://app.example.test/", "https://app.example.test:443/", " http://localhost:3000/",
            "https://app.example.test\\@evil.test/", "https://app.example.test/é 🚀"]
    group.add("validate_redirect_url", [(f"{i + 1}: {url or repr(url)}", [url]) for i, url in enumerate(urls)], redirect,
              f"Allowed: {' and '.join(ORIGINS)}. Refusals answer 400.")
    here = "http://localhost:3000/billing"
    prices = {"growth": "price_g", "enterprise": ""}
    group.add(
        "create_checkout_session",
        [
            ("Stripe, new customer", ["stripe", prices, None, "growth", here, here]),
            ("Stripe, known customer", ["stripe", prices, "cus_1", "growth", f"{here}?a=1", here]),
            ("Stripe, customer from mock mode", ["stripe", prices, "cus_mock_5", "growth", here, here]),
            ("Stripe, plan without a price", ["stripe", prices, "cus_1", "enterprise", here, here]),
            ("mock", ["mock", prices, None, "growth", here, here]),
            ("mock, address with a question mark", ["mock", prices, None, "enterprise", f"{here}?a=1", here]),
            ("off", ["off", prices, None, "growth", here, here]),
            ("bad success address", ["mock", prices, None, "growth", "https://evil.test/", here]),
            ("bad cancel address", ["mock", prices, None, "growth", here, "https://evil.test/"]),
        ],
        checkout, "Arguments: mode, STRIPE_PRICES, customer, plan, success_url, cancel_url. The random part of a mock id is fixed.",
    )
    group.add(
        "create_portal_session",
        [
            ("Stripe", ["stripe", "cus_1", here]), ("Stripe, no customer", ["stripe", None, here]),
            ("Stripe, customer from mock mode", ["stripe", "cus_mock_5", here]), ("mock", ["mock", None, here]),
            ("mock, address with a question mark", ["mock", None, f"{here}?a=1"]), ("off", ["off", "cus_1", here]),
            ("bad address", ["mock", None, "https://evil.test/"]),
        ],
        portal, "Arguments: mode, customer, return_url.",
    )
    return group


GROUPS = [stripe_group]
