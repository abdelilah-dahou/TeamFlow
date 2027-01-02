"""Step 4: the agent seats, how people name them, and what each is told."""

from agents import registry, users
from agents.agent_prompter import extract_agent_tags
from agents.directives import detect_directives, is_question
from django.test import override_settings

from common import ODD_TEXTS, Group, Repeat

ONE = [(name, [text]) for name, text in ODD_TEXTS]


def registry_group():
    group = Group("registry", 4, "backend/agents/registry.py, users.py, directives.py, agent_prompter.py")
    group.add("agent_seats", [("all", [])], lambda: registry.AGENT_SEATS, "Every seat, in order.")
    group.add("agent_aliases", [("all", [])], lambda: registry.AGENT_ALIASES)
    group.add("active_agent_status", [("model ready", [True]), ("no model", [False])], registry.active_agent_status)

    names = sorted({*registry.AGENT_SEATS, *registry.AGENT_ALIASES})
    display = [seat["name"] for seat in registry.AGENT_SEATS.values()]
    asked = [(f"key {name}", [name]) for name in names]
    asked += [(f"name {name}", [name]) for name in display]
    asked += [(f"name with underscores {name}", [name.replace(" (AI)", "").replace(" ", "_")]) for name in display]
    asked += [(f"address {seat['email_local']}", [seat["email_local"]]) for seat in registry.AGENT_SEATS.values()]
    asked += [("capitals and spaces", ["  QA  "]), ("unknown", ["nobody"]), ("nothing given", [None])]
    group.add("resolve_agent_key", asked + ONE, registry.resolve_agent_key)
    group.add(
        "get_agent_spec",
        [(f"seat {key}", [key]) for key in registry.AGENT_SEATS] + [("unknown", ["nobody"])],
        registry.get_agent_spec,
        "The seat with its system_instructions, word for word.",
    )

    identifiers = asked + [
        (f"full address {seat['email_local']}", [f"{seat['email_local']}+organization-7@agents.example.test"])
        for seat in registry.AGENT_SEATS.values()
    ]
    identifiers += [
        ("custom agent", ["custom-3f2a"]),
        ("custom agent address", ["Custom-3F2A+organization-7@agents.example.test"]),
    ]
    group.add("agent_key_from_identifier", identifiers, users.agent_key_from_identifier)

    def scoped_email(key, organization, domain):
        with override_settings(AGENT_EMAIL_DOMAIN=domain):
            return users._scoped_email(key, organization)

    group.add(
        "scoped_email",
        [
            ("usual", ["pm", 7, "agents.example.test"]),
            ("no domain", ["pm", 7, ""]),
            ("domain with spaces around", ["lead", 7, " agents.example.test "]),
            ("domain that is not one", ["lead", 7, "agents.example.test/evil@x"]),
            ("domain with a line end", ["lead", 7, "agents.example.test\nx"]),
        ],
        scoped_email,
        "Arguments: seat, organization, AGENT_EMAIL_DOMAIN.",
    )
    group.add(
        "extract_agent_tags",
        ONE + [
            ("one", ["@pm please plan this"]),
            ("several in order, no repeats", ["@qa then @backend_core then @QA"]),
            ("two names of one seat stay two", ["@marcus @backend"]),
            ("all, swarm and team", ["@swarm and @team and @all"]),
            ("all beside a name", ["@pm @all"]),
            ("unknown", ["@nobody hello"]),
            ("in an address", ["write to a@pm.example.test"]),
            ("dash", ["@backend-1 @backend-"]),
            ("accent after the name", ["@pmé"]),
            ("very long", [Repeat("@qa @nobody ", 5000)]),
        ],
        extract_agent_tags,
    )
    orders = [
        ("git pull", ["git pull"]), ("pull latest", ["Please pull the latest changes"]),
        ("sync with main", ["synchronize the workspace with main"]), ("French pull", ["Synchronise le code"]),
        ("build", ["run the build"]), ("static checks", ["Run static checks now"]), ("French build", ["lance le build"]),
        ("push", ["push my feature branch"]), ("git push", ["GIT PUSH"]),
        ("all three", ["git pull, run the build and git push"]),
        ("question mark", ["git push?"]), ("question word", ["How do I git push"]),
        ("French question", ["Est-ce que git push marche"]), ("push notifications", ["Add push notifications"]),
        ("pull request feedback", ["Look at the pull request feedback"]),
        ("question word joined to a letter", ["Whatever, git push"]),
        ("accent right after the phrase", ["git pushé"]), ("nothing given", [None]),
    ]
    group.add("detect_directives", ONE + orders, detect_directives, "A set, written here in alphabetical order.")
    group.add("is_question", ONE + orders, is_question)
    return group


GROUPS = [registry_group]
