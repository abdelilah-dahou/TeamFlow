"""Steps 10, 12 and 14: every prompt sent to a model, word for word.

The functions that build them also touch the database and Git, so those parts are replaced here
and the prompt is caught at the moment it would be sent.
"""

from types import SimpleNamespace
from unittest import mock

from agents import antigravity_sdk, custom_agent_runner, pm_service, swarm_chain
from agents.llm import LLMResult
from agents.nodes import backend_agent, frontend_agent

from common import Group, Repeat, patched

NOTHING = mock.MagicMock()
TICKETS = [
    ("usual", {"title": "Add a login page", "description": "Email and password, with an error message."}),
    ("no description", {"title": "Add a login page", "description": ""}),
    ("quotes", {"title": "Fix \"it's broken\"", "description": "It's 'here' and \"there\" \\ back"}),
    ("other languages", {"title": "Déployer 部署 🚀", "description": "ligne 1\nligne 2\tİ ½"}),
    ("title without letters", {"title": "部署 !!!", "description": "x"}),
    ("long title", {"title": "A very long title that goes on - and on, until it has to be cut", "description": "x"}),
    ("very long description", {"title": "Long", "description": Repeat("détail 🚀 ", 3000)}),
]


def ticket(fields, **more):
    project = SimpleNamespace(name="Parity Shop", description="A small shop", github_repo="parity-owner/shop")
    values = {"id": 7, "project": project, "project_id": 3, "organization": SimpleNamespace(id=5), "organization_id": 5,
              "status": "todo", "priority": "medium", "task_type": "feature", **fields, **more}
    return SimpleNamespace(**values, save=lambda **_: None)


def comment_store(comments):
    """Stands in for Comment.objects: newest first, as the queries ask."""
    rows = [
        SimpleNamespace(body=body, author=SimpleNamespace(name=name, email=f"{name}@example.test") if name else None)
        for name, body in reversed(comments)
    ]
    query = mock.MagicMock()
    query.filter.return_value = query
    query.select_related.return_value = query
    query.order_by.return_value = rows
    return SimpleNamespace(objects=query)


def catch_node(module, node, fields, context):
    """Runs a graph node up to its model call and returns the prompts and the branch name."""
    seen = {}

    def model(system, user, **_):
        seen.update(system=system, user=user)
        return LLMResult(text="nothing to write")

    def checkout(branch, **_):
        seen["branch"] = branch
        return {"success": True}

    def commit(**values):
        seen["commit_message"] = values["message"]
        return {"success": False, "output": ""}

    state = {"ticket_id": 7, "project_id": 3, "github_repo": "parity-owner/shop", "workspace_path": "/tmp/parity",
             "retrieved_context": context, **fields}
    with patched(module, Task=NOTHING, get_agent_user_for_task=NOTHING, emit_state_event=NOTHING, git_pull=NOTHING,
                 add_ticket_comment=NOTHING, log_task_activity=NOTHING, publish_agent_event=NOTHING,
                 run_project_build=lambda _: {"success": True, "output": ""}, generate_text_detailed=model,
                 git_checkout_branch=checkout, git_commit=commit):
        node(state)
    return seen


CONTEXTS = [
    ("no context", []),
    ("two pieces", ["[a.md] one", "[b.md] two"]),
    ("apostrophe", ["it's here"]),
    ("both kinds of quotes", ["it's \"here\""]),
    ("double quotes only", ['say "hi"']),
    ("line ends, tabs and backslashes", ["a\nb\tc\\d\re"]),
    ("control and invisible characters", ["\x00\x1f\x7f\x85\u00a0\u00ad\u200b\u2028\ufeff\ue000"]),
    ("letters outside ASCII stay", ["é 部署 🚀 𝒳 \U000e0041"]),
]


def graph_cases():
    cases = [(name, [fields, ["[a.md] one"]]) for name, fields in TICKETS]
    return cases + [(f"context: {name}", [TICKETS[0][1], context]) for name, context in CONTEXTS]


def chain(fields, instruction, chunks):
    """Backend and frontend prompts of one chain run, its branch and its validation contract."""
    calls = []

    def model(system, user, **_):
        calls.append({"system": system, "user": user})
        return "code" if len(calls) == 1 else None

    task = ticket(fields)
    outcome = SimpleNamespace(report="", written_files=[])
    comments = mock.MagicMock()
    with patched(swarm_chain, ensure_task_organization=lambda value: value, get_project_workspace=lambda _: "/tmp/3_shop",
                 git_pull=NOTHING, emit_agent_event=NOTHING, get_or_create_agent_user=NOTHING, TaskActivity=NOTHING,
                 Comment=comments, query_similar_chunks=lambda *_, **__: [{"content": text} for text in chunks],
                 generate_text=model, apply_code_changes=lambda **_: outcome):
        try:
            swarm_chain.execute_full_swarm_chain(task, instruction=instruction)
        except swarm_chain.SwarmBlocked:
            pass
    plan = comments.objects.create.call_args_list[0].kwargs["body"]
    return {"backend": calls[0], "frontend": calls[1], "validation_contract": task.validation_contract, "plan_comment": plan}


def mention(fields, prompt, seat, context, comments, tools):
    """The prompt of an @mention or prompt run."""
    seen = {}

    def model(system, user, **_):
        seen.update(system=system, user=user)
        return LLMResult(text="answer")

    engine = antigravity_sdk.AntigravityAgentEngine(seat)
    with patched(antigravity_sdk, Comment=comment_store(comments)), \
            mock.patch("agents.llm.generate_text_detailed", model), \
            mock.patch("agents.code_writer.parse_and_apply_code_changes", lambda *_, **__: ""):
        engine._build_antigravity_response(ticket(fields), prompt, context, [SimpleNamespace(name=n, output="") for n in tools])
    return seen


class Caught(Exception):
    pass


def plan(project, creator, text, context):
    seen = {}

    def model(system, user, **_):
        seen.update(system=system, user=user)
        raise Caught

    person = SimpleNamespace(name=creator, is_authenticated=True)
    owner = SimpleNamespace(id=3, organization=None, **project)
    with patched(pm_service, get_or_create_agent_user=lambda *_: SimpleNamespace(name="Athena (AI)"),
                 retrieve_context=lambda *_, **__: context, require_text=model):
        try:
            pm_service.decompose_plan_and_create_tasks(owner, text, person)
        except Caught:
            pass
    return seen


def custom_system(name, title, instructions, can_write_code):
    agent = SimpleNamespace(user=SimpleNamespace(name=name), title=title, instructions=instructions, can_write_code=can_write_code)
    return custom_agent_runner.build_system_prompt(agent, "TICKET-0123456789abcdef")


def custom_ticket(fields, comments, chunks):
    store = comment_store(comments)
    with patched(custom_agent_runner, Comment=store,
                 query_similar_chunks=lambda *_, **__: [{"file_path": path, "content": text} for path, text in chunks]):
        return custom_agent_runner.build_ticket_prompt(ticket(fields), "TICKET-0123456789abcdef")


def prompts_group():
    group = Group("prompts", 14, "backend/agents/nodes, swarm_chain.py, antigravity_sdk.py, pm_service.py, custom_agent_runner.py")
    first = TICKETS[0][1]
    group.add(
        "graph_backend", graph_cases(), lambda f, c: catch_node(backend_agent, backend_agent.backend_agent_node, f, c),
        "The context list is written the way Python prints a list, quotes and all.",
    )
    group.add(
        "graph_frontend", graph_cases(), lambda f, c: catch_node(frontend_agent, frontend_agent.frontend_agent_node, f, c),
    )
    group.add(
        "chain",
        [(name, [fields, "", []]) for name, fields in TICKETS]
        + [("with an instruction and context", [first, "Keep it small", ["one", "two"]])],
        chain, "Arguments: ticket, instruction, contents of the project files found.",
    )
    talk = [["Owner", "Please start"], ["Athena (AI)", "On it.\nDone soon."], [None, "from nobody"]]
    group.add(
        "mention",
        [(name, [fields, "What is next?", "pm", [], [], []]) for name, fields in TICKETS]
        + [(f"seat {seat}", [first, "Go", seat, ["[a.md] one"], [], []]) for seat in antigravity_sdk_seats()]
        + [("comments, four pieces of context and tools", [first, "Go", "qa", ["1", "2", "3", "4"], talk, ["git_pull", "x"]])],
        mention, "Arguments: ticket, prompt, seat, context, comments (oldest first), tools that ran.", step=12,
    )
    shop = {"name": "Parity Shop", "description": "A small shop"}
    group.add(
        "plan",
        [
            ("usual", [shop, "Parity Owner", "# Shop\nSell things", ["[a.md] one"]]),
            ("no description and no context", [{"name": "X", "description": None}, "Owner", "Sell", []]),
            ("creator without a name", [shop, "", "Sell", []]),
            ("spaces around", [shop, "Owner", "  \n Sell things \n", []]),
            ("very long", [shop, "Owner", Repeat("Vendre des vélos 🚲. ", 2000), []]),
        ],
        plan, "Arguments: project, creator's name, plan, context.", step=12,
    )
    group.add(
        "custom_agent_system",
        [
            ("text only", ["Nora", "Support writer", "Write replies.", False]),
            ("may write code", ["Nora", "Helper", "Write code.\nKeep it small.", True]),
        ],
        custom_system, "Arguments: name, title, instructions, may write code.", step=10,
    )
    group.add(
        "custom_agent_ticket",
        [(name, [fields, [], []]) for name, fields in TICKETS]
        + [("comments and files", [first, talk, [["a.md", "one"], ["b.md", "two"]]]),
           ("very long comment", [first, [["Owner", Repeat("é🚀", 6000)]], []])],
        custom_ticket, "Arguments: ticket, comments (oldest first), files found.", step=10,
    )
    return group


def antigravity_sdk_seats():
    from agents.registry import AGENT_SEATS

    return list(AGENT_SEATS)


GROUPS = [prompts_group]
