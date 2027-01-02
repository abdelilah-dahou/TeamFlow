# Full runs

Agents work on tickets with saved model answers and a fake GitHub that is a real Git server. What they
leave behind is compared: the ticket, comments, events, handoffs, approvals, branches, commits, files
and pull requests.

```bash
node parity/runs/run.mjs                  # NestJS in this folder
node parity/runs/run.mjs --only chain     # only scenarios whose name contains this
node parity/runs/run.mjs --reference      # does the Python version still do this?
node parity/runs/run.mjs --reference --plant   # one saved answer is changed; must end with FAILED
node parity/runs/run.mjs --stacks 1       # fewer at once, for a small computer (the default is 2)
```

## Files

- `scenarios.mjs`: the scenarios, each with the `step` that must make it work.
- `recorded.json`: what the Python version left behind. `saved-answers.json`: the model's answers.
- `changed-prompts.json`: prompts that changed on purpose, see below.
- `pending.json` and `approved.json`: as in [routes](../routes/README.md). `case` is the scenario's name.

## Saved answers

The fake model finds an answer by the prompt, after identifiers and times are replaced. So the
new prompt must have exactly the text of the old one, or of the one that replaced it (below). For another prompt the run shows where it differs
from the nearest saved one. Fix the prompt first; everything after it follows from it. The prompts are
also in the function data (group `prompts`), which is much quicker to work with.

The model speaks the Ollama protocol, so the new code reaches it through its normal provider settings
(`lib/settings.mjs`). Nothing in the application knows that it is being tested.

## Changed prompts

`changed-prompts.json` holds the prompts that differ from the Python version on purpose, each with its
`reason`. `replaces` is the number of the saved prompt whose answers it gets, so the rest of the run stays
comparable. The old text of a changed prompt is not known any more: going back to it fails, and so does a
changed prompt that is not asked. After a wanted change:

```bash
node parity/runs/run.mjs --record-prompts      # with --only for some of the scenarios
```

It writes the new texts and ends with FAILED until each new one has a reason. Read `git diff` first: only
what you meant to change may change. The same prompts in the function data need an entry in
`../functions/approved.json`.

## Differences you will meet

- "graph: a project without a repository" worked in the old version. The new one refuses it with a 400,
  because agents only write code in projects linked to GitHub. Approved.
- "graph: a repository that existed before" recorded an old bug: agents never saw the project's files,
  and the quality check was "unverified". Now the project's tests run and a person can release it. Approved.
- "graph: search engines" recorded a loop that ended as a failed run. Now the ticket reaches QA. Approved.
- A new repository has one commit more, so `<commit 3>` became `<commit 4>` in many texts.
- The fake GitHub runs no code. It decides an Actions run from the files; see the top of `lib/fake-github.mjs`.

## Add a scenario

Add it to `scenarios.mjs` with `write`, the invented model, which is only used while recording. Then run
`node parity/runs/run.mjs --record --only "your scenario"` and read what was recorded. Add its name to
`pending.json` if NestJS can't do it yet.
