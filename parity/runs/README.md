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

`--plant` needs a version that can already run the graph, so until step 14 use it with `--reference`.

## Files

- `scenarios.mjs`: the scenarios, each with the `step` that must make it work.
- `recorded.json`: what the Python version left behind. `saved-answers.json`: the model's answers.
- `pending.json` and `approved.json`: as in [routes](../routes/README.md). `case` is the scenario's name.

## Saved answers

The fake model finds an answer by the prompt, after identifiers and times are replaced. So the
new prompt must have exactly the text of the old one. For another prompt the run shows where it differs
from the nearest saved one. Fix the prompt first; everything after it follows from it. The prompts are
also in the function data (group `prompts`), which is much quicker to work with.

The model speaks the Ollama protocol, so the new code reaches it through its normal provider settings
(`lib/settings.mjs`). Nothing in the application knows that it is being tested.

## Differences you will meet

- "graph: a project without a repository" worked in the old version. The new one refuses it with a 400,
  because agents only write code in projects linked to GitHub. Approve it when step 14 answers that.
- "graph: a repository that existed before" recorded an old bug: agents never saw the project's files,
  and the quality check was "unverified". The new version should do better. Approve that then.
- The two custom agent scenarios wait for creating a repository (step 12) and the list of approvals
  (step 14). Then approve what is gone on purpose: `celery_task_id`, and in the report and the pull
  request the diff, the server's folder and the output of `git pull`.

## Add a scenario

Add it to `scenarios.mjs` with `write`, the invented model, which is only used while recording. Then run
`node parity/runs/run.mjs --record --only "your scenario"` and read what was recorded. Add its name to
`pending.json` if NestJS can't do it yet.
