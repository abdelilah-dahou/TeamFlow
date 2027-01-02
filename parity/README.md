# Parity: does NestJS do what the Python version did?

Three proofs compare the new API with recorded answers of the Python version (`backend/` plus the
gateway of commit `8e5285c`). The recordings are in Git, so daily work needs no Python.

| Proof | Question | Command (from the repository root) | Time |
|---|---|---|---|
| [Function data](functions/README.md) | Does a ported function give the same answer to the same input? | `node parity/functions/run.mjs` | seconds |
| [Routes](routes/README.md) | Does every route give the same answer? | `node parity/routes/run.mjs` | about 1 minute |
| [Full runs](runs/README.md) | Do agents leave the same tickets, events, commits and pull requests behind? | `node parity/runs/run.mjs` | 1 to 3 minutes |

Exit code 0 means equal, 1 means at least one problem, 2 means a wrong option. `--help` lists the options.

## Before the first run

- Docker is running, and `git` and Node.js 22 are installed.
- `cd backend-nest && npm ci --legacy-peer-deps && npx prisma generate`

`parity/` itself has no dependencies. Everything is invented: a fake GitHub, a fake Slack and a fake
model run on this computer, and nothing is sent or paid.

## The loop when you port a feature

1. Find your step in `functions/data/*.json` (`"step": 4`), `routes/pending.json` and `runs/pending.json`.
2. Port the functions, add their specs, and run `node parity/functions/run.mjs --step 4`.
3. Port the routes and runs. As soon as one answers, its proof asks you to remove it from `pending.json`.
4. The step is done when it has no pending entry left and all three commands exit with 0.

A difference has only three ways out:

- **It is a mistake in the new code.** Fix the code. This is the normal case.
- **It is wanted.** Add it to `approved.json` with a reason a reviewer can judge. An approval that is
  no longer needed fails too, so the list stays short.
- **It is only a number, a time or an identifier that differs in every run.** Then
  `lib/normalise.mjs` should replace it, and all recordings must be checked again with `--reference`.
  Never hide a real value there.

Never edit `recorded.json`, `saved-answers.json` or `functions/data/` by hand, and never record from NestJS.
The one exception is `runs/changed-prompts.json`, the prompts that changed on purpose (see [full runs](runs/README.md)).

## The Python reference

`--reference` runs the Python version again and compares it with the recordings. `--record` does the
same and overwrites them; use it only after changing a request, a scenario or an exporter. `--plant`
puts one difference in on purpose, and must end with `FAILED`.

The reference is its own Docker project with a new name, new ports and an empty database each time, and
is removed at the end. It never touches another TeamFlow on this computer. It uses the images
`teamflow-one-backend` and `teamflow-one-backend_nest` when they exist, and otherwise builds
`teamflow-reference-backend` and `teamflow-reference-gateway`. Building the gateway needs commit
`8e5285c` in your clone.

## Several at once

Names and ports are new in every run, so proofs can run side by side. The API runs from
`backend-nest/dist`, so start only one build per folder: build once, then set `PARITY_SKIP_BUILD=1`
for the others. One new stack needs a small Postgres container and one Node.js process. One Python
stack needs about 1 GB in Docker, so run one of those at a time on a small computer (`--stacks 1`).

| Variable | Meaning |
|---|---|
| `PARITY_SKIP_BUILD=1` | Use `backend-nest/dist` as it is. After a code change this tests the old code. |
| `PARITY_BACKEND_IMAGE` | Another image of `backend/`. It is built if it does not exist, and refused if its code differs. |
| `PARITY_GATEWAY_IMAGE` | Another image of the old gateway. |
| `PARITY_OLD_GATEWAY_REF` | Another commit for the old gateway. |

If a run was killed hard, look for `teamflow-parity-db-*` containers and `teamflow-reference-*`
projects (`docker ps -a`), and remove only those.
