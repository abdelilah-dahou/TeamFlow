# Route comparison

Sends the same requests, in the same order, to an empty TeamFlow and compares every status and body
with the answers of the Python version.

```bash
node parity/routes/run.mjs                  # NestJS in this folder
node parity/routes/run.mjs --only billing   # show only these; all still run, since they build on each other
node parity/routes/run.mjs --reference      # does the Python version still answer this?
node parity/routes/run.mjs --plant          # must end with FAILED
```

## Files

- `requests/*.mjs`: the requests, in order. Later requests use identifiers saved by earlier ones.
- `recorded.json`: what the Python version answered. Never edit it by hand.
- `pending.json`: requests NestJS cannot answer yet, by step of the plan.
- `approved.json`: differences that are wanted.

## Pending

A plain name must answer "not available in this version". When you port the feature, the proof tells
you to remove the name. Some routes work already, but show data that another feature creates:

```json
{ "8": ["billing: plans", { "name": "workspace: one", "after": "billing: plans" }] }
```

`workspace: one` may differ until `billing: plans` works. After that it must be equal.

## Approve a difference

```json
{ "case": "tickets: delete", "path": "$.status", "step": "2", "new": 200,
  "reason": "The old version answered 500 for a ticket with a history." }
```

`case` is the name of the request and `*` stands for anything. `path` is the place in the answer: `$` is
all of it, `$.body.detail` one field. With `new`, exactly that value is approved. Leave it out only when
the value can't be known, and say why in `reason`.

## Add a request

```js
{ name: 'tickets: create', method: 'POST', path: '/api/tasks', as: 'owner',
  body: (v) => ({ project: v.project, title: 'Add a login page' }), save: { ticket: (b) => b.id } },
{ name: 'tickets: one', path: (v) => `/api/tasks/${v.ticket}`, as: 'owner' },
```

- `as` is who asks: `owner`, `member` or `outsider`. Without it, nobody is signed in.
- `save` keeps a value of the answer; `v` gives it back. A request that needs a missing value is not run.
- `sql` instead of `path` prepares something no route can. `v.reference` is true for the Python version.

Add it where its data exists, run `--record`, and look at `git diff`: only your request and the lists
that show your data may change. Then run without options. If NestJS can't answer yet, add it to `pending.json`.
