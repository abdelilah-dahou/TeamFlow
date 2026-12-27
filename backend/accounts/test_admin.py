import re
from pathlib import Path

from django.conf import settings
from django.test import Client, SimpleTestCase, TestCase
from django.contrib.auth import get_user_model
from django.urls import reverse

User = get_user_model()


class AdminFrontendTests(TestCase):
    def setUp(self):
        self.client = Client()
        self.admin_user = User.objects.create_superuser(
            email="admin@teamflow.dev",
            password="AdminPassword123!",
            name="Super Admin",
        )

    def test_admin_login_page_renders(self):
        response = self.client.get(reverse("admin:login"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "TeamFlow console")
        self.assertContains(response, "tf-auth-card")
        self.assertContains(response, "Back to web app")
        self.assertContains(response, "teamflow_admin.css")

    def test_admin_index_page_renders_with_deck(self):
        self.client.force_login(self.admin_user)
        response = self.client.get(reverse("admin:index"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "RabbitMQ 3.13")
        self.assertContains(response, "Inspect DLQ")
        self.assertContains(response, "tf-ops-banner")
        self.assertContains(response, "tf-dashboard-grid")

    def test_admin_dlq_changelist_renders(self):
        self.client.force_login(self.admin_user)
        response = self.client.get(reverse("admin:queues_deadlettermessage_changelist"))
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "dead letter queue")
        self.assertContains(response, "Replay all pending")


class CarminTokensTests(SimpleTestCase):
    """The console and the web app draw from the same brand chart."""

    css = Path(settings.BASE_DIR) / "static" / "admin" / "css"

    def test_tokens_match_the_web_app(self):
        source = Path(settings.BASE_DIR).parent / "frontend" / "src" / "styles" / "carmin-tokens.css"
        if not source.exists():
            self.skipTest("The backend image does not hold the frontend sources")
        self.assertEqual((self.css / "carmin_tokens.css").read_text(), source.read_text())

    def test_no_hard_coded_colour(self):
        sheet = (self.css / "teamflow_admin.css").read_text()
        self.assertEqual(re.findall(r"#[0-9a-fA-F]{3,8}\b(?=[;, )])|rgba?\(", sheet), [])
