"""Steps 6 and 11: reading files out of a model's answer, checking them, and naming branches."""

import json
import os
import tempfile
from dataclasses import asdict
from types import SimpleNamespace

from agents import code_writer
from agents.git_service import _normalize_repo, check_js_bracket_balance
from agents.tools.github_tool import _parse_pr_url
from agents.verification.toolchain import detect_plan
from agents.verification.workflow_template import WORKFLOW_TEMPLATE

from common import ODD_TEXTS, Group, Repeat, patched

FENCE = "`" * 3
ONE = [(name, [text]) for name, text in ODD_TEXTS]
ANSWERS = [
    ("one file", "FILE: src/a.py\nCODE:\nprint(1)\n---\n"),
    ("two files", "FILE: a.py\nCODE:\nx = 1\n---\nFILE: b.py\nCODE:\ny = 2\n---"),
    ("fenced", f"FILE: a.ts\n{FENCE}ts\nconst a = 1;\n{FENCE}\nbye"),
    ("CODE and a fence", f"FILE: a.ts\nCODE:\n{FENCE}ts\nconst a = 1;\n{FENCE}\n---"),
    ("no end mark", "FILE: a.py\nCODE:\nprint(1)"),
    ("heading and bold", f"### FILE: `src/a.py`\n{FENCE}\n1\n{FENCE}\n**File: b.py**\n{FENCE}\n2\n{FENCE}"),
    ("French", f"Fichier: a.py\n{FENCE}\n1\n{FENCE}"),
    ("small letters", "file: a.py\ncode:\n1\n---"),
    ("path with a space", "FILE: my file.py\nCODE:\n1\n---"),
    ("path with a hash and stars", "FILE: a#b.py\nCODE:\n1\n---\nFILE: *c.py*\nCODE:\n2\n---"),
    ("file without code", "FILE: a.py\nFILE: b.py\nCODE:\n1\n---"),
    ("a FILE line inside the code", "FILE: a.py\nCODE:\n# FILE: b.py\nx = 1\n---"),
    ("three dashes inside the code", "FILE: a.md\nCODE:\n---\ntitle: x\n---\ntext\n---"),
    ("answer with Windows line ends", "FILE: a.py\r\nCODE:\r\nprint(1)\r\n---\r\n"),
    ("path in other languages", "FILE: déjà/部署.py\nCODE:\nprint('🚀')\n---"),
    ("no file", "I would change nothing."),
    ("empty file", "FILE: a.py\nCODE:\n---"),
    ("very long", Repeat("FILE: a.py\nCODE:\nprint(1)\n---\n", 2000)),
]


def written(answer, title):
    """What the chain, mention and custom-agent runs save, their branch and commit."""
    seen = {}

    def checkout(branch, **_):
        seen["branch"] = branch

    def commit(**values):
        seen["commit_message"] = values["message"]
        return {"success": False, "output": ""}

    task = SimpleNamespace(id=7, title=title, project=SimpleNamespace(github_repo="o/r", name="Shop"))
    with tempfile.TemporaryDirectory() as folder, \
            patched(code_writer, git_pull=lambda *_, **__: {}, git_checkout_branch=checkout, git_commit=commit,
                    run_project_build=lambda _: {"success": True}):
        outcome = code_writer.apply_code_changes(answer, folder, task=task, agent_info={"name": "A", "email": "a", "role": "backend"})
        files = {}
        for name in outcome.written_files:
            with open(os.path.join(folder, name), encoding="utf-8", newline="") as file:
                files[name] = file.read()
    return {**seen, "written": outcome.written_files, "files": files}


BRACKETS = [
    ("balanced", "function a() { return [1, (2)]; }"),
    ("never closed", "function a() {\n  return 1;\n"),
    ("closed too often", "a())"),
    ("closed by another", "a(]"),
    ("in strings", "const a = '('; const b = \"[\"; const c = `{`;"),
    ("in comments", "// (\n/* [ \n { */ a()"),
    ("in a pattern", "const r = /[(]/; a.replace(/\\(/g, ')')"),
    ("division is not a pattern", "const x = (a / b) / (c);"),
    ("apostrophe in text", "<p>Don't stop (now)</p>"),
    ("escaped quote", "const a = 'it\\'s (';"),
    ("template over lines", "const a = `(\n[\n`; b()"),
    ("value inside a template", "const a = `${b(`x`)}`"),
    ("pattern after return", "return /[)]/.test(x)"),
    ("brackets over odd line separators", "a(\u2028)\x0c{\x85}\r\n[\r]"),
    ("emoji and accents", "const é = '🚀('; f(é)"),
    ("comment never closed", "/* ("),
]

PATHS = ["a.py", "src/a.py", "./src//a.py", " a.py ", "src\\a.py", "", "/etc/passwd", "C:/x", "c:x", "../a", "a/../b", "a/..b",
         ".git/hooks/x", "a/.GIT/x", ".github/workflows/x.yml", ".", "a/.", "déjà/部署.py", "a b/c.py"]

FOLDERS = [
    ("nothing", {}),
    ("readme only", {"README.md": "x"}),
    ("node with build and test", {"package.json": {"scripts": {"build": "x", "test": "vitest"}}, "package-lock.json": {}}),
    ("node without scripts", {"package.json": {}}),
    ("node with the default test", {"package.json": {"scripts": {"test": 'echo "Error: no test specified" && exit 1'}}}),
    ("typescript without build", {"package.json": {"devDependencies": {"typescript": "5"}}, "tsconfig.json": {}}),
    ("typescript with build", {"package.json": {"scripts": {"build": "tsc"}, "dependencies": {"typescript": "5"}}, "tsconfig.json": {}}),
    ("package.json is not JSON", {"package.json": "{", "requirements.txt": ""}),
    ("package.json is a list", {"package.json": []}),
    ("python", {"requirements.txt": "", "app/test_x.py": ""}),
    ("python with pyproject and no tests", {"pyproject.toml": "", "a.py": ""}),
    ("python with a tests folder", {"requirements.txt": "", "pyproject.toml": "", "tests/x.txt": ""}),
    ("both, in folders", {"web/package.json": {"scripts": {"build": "x"}}, "api/requirements.txt": "", "api/x_test.py": ""}),
    ("two folders deep", {"a/b/package.json": {}, "a/b/c/package.json": {}}),
    ("folders that are skipped", {"node_modules/x/package.json": {}, "dist/package.json": {}, ".venv/requirements.txt": ""}),
]


def plan_of(files):
    with tempfile.TemporaryDirectory() as folder:
        for name, content in files.items():
            path = os.path.join(folder, name)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w", encoding="utf-8") as file:
                file.write(content if isinstance(content, str) else json.dumps(content))
        return asdict(detect_plan(folder))


def safe_path(path):
    with tempfile.TemporaryDirectory() as folder:
        found = code_writer.safe_workspace_path(folder, path)
        return found and os.path.relpath(found, os.path.realpath(folder))


def code_group():
    group = Group("code", 6, "backend/agents/code_writer.py, git_service.py, tools/github_tool.py, verification/")
    answers = [(name, [text]) for name, text in ANSWERS]
    group.add("parse_file_blocks", answers + ONE, code_writer.parse_file_blocks, "Used by the graph run.")
    group.add(
        "apply_code_changes", [(name, [text, "Add a login page"]) for name, text in ANSWERS]
        + [(f"title: {name}", [ANSWERS[0][1], text]) for name, text in ODD_TEXTS],
        written, "Used by chain, mention and custom-agent runs. Arguments: answer, title of ticket 7. Empty when no file was found.",
    )
    group.add("clean_code_content", ONE + [
        ("fence around", [f"{FENCE}python\nx = 1\n{FENCE}"]), ("fence at the start only", [f"{FENCE}\nx"]),
        ("line end at the very end", ["a\r\nb\r"]), ("fence without a line end", [f"{FENCE}x{FENCE}"]),
    ], code_writer.clean_code_content)
    group.add("safe_workspace_path", [(f"{i + 1}: {path}", [path]) for i, path in enumerate(PATHS)], safe_path,
              "The path inside the project, or null when it is refused.")
    group.add("check_js_bracket_balance", [(name, [text, "src/a.ts"]) for name, text in BRACKETS + ODD_TEXTS]
              + [("very deep", [Repeat("(", 3000), "a.ts"])], check_js_bracket_balance)
    repos = ["o/r", "https://github.com/O/R.git", "http://x@github.com/o/r/", "git@github.com:o/r.git", "", None, " o/r "]
    group.add("normalize_repo", [(f"{i + 1}: {repo}", [repo]) for i, repo in enumerate(repos)], _normalize_repo,
              "How a protected repository is compared.")
    pulls = ["https://github.com/o/r/pull/12", " https://github.com/o/r/pull/12/files ", "https://github.com/o/r/pull/x",
             "http://github.com/o/r/pull/1", "https://github.com/o/r/issues/1", "https://evil.test/o/r/pull/1", "", None]
    group.add("parse_pr_url", [(f"{i + 1}: {url}", [url]) for i, url in enumerate(pulls)], _parse_pr_url)
    group.add("detect_plan", [(name, [files]) for name, files in FOLDERS], plan_of,
              "Argument: the files of the project.", step=11)
    group.add("verification_workflow", [("text", [])], lambda: WORKFLOW_TEMPLATE,
              "The file committed to a project.", step=11)
    return group


GROUPS = [code_group]
