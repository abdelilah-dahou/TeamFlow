# Function data

`data/*.json` holds what the Python functions answered to invented inputs: normal ones and odd ones
(empty, very long, Unicode, wrong types). A spec runs the ported function on the same inputs.

```bash
node parity/functions/run.mjs               # every ported function that has a spec; lists the others
node parity/functions/run.mjs --step 4      # also fails when a function of step 4 has no spec
node parity/functions/run.mjs --reference   # does Python still give these answers?
node parity/functions/run.mjs --reference --plant   # must end with FAILED
```

## Check a ported function

Put this in a spec next to your code. The file name must end in `.spec.ts`:

```ts
import { checkFunctionData } from '../../../test/function-data.js';
import { containsSecret, removeSecrets } from './secret-scan.js';

describe('secret scan', () => {
  checkFunctionData('secret-scan', {
    contains_secret: containsSecret,
    remove_secrets: (text: string) => removeSecrets(text),
  });
});
```

The first argument is the file name in `data/`, the keys are the names inside it. Your function may
have another shape: adapt it in the arrow function. It can be async. The spec also runs in `npm test`.
A failure shows the case, the place in the answer, the Python value and yours.

## Read the data

Each function has `step` (the step of the plan that ports it), `about` (which Python function it is and
what the arguments and the answer mean: read it first) and `cases` with `name`, `args` and `result` or
`error` (the message of the error your function must throw).

Short forms, which the check writes out for you:

| Form | Where | Meaning |
|---|---|---|
| `{"$repeat": ["ab", 3]}` | input | `ababab` |
| `{"$join": [...]}` | input | The parts as one text. Secret-looking values are split, so scanners stay quiet. |
| `{"$same": true}` | result | The first argument, unchanged |
| `{"$sha256", "length", "start", "end"}` | result | A text of more than 4000 characters |
| `{"$sparse": {...}, "length"}` | result | A long list of numbers, only those that are not 0 |

Numbers may differ by 0.000000001. `undefined` counts as `null`, and a `Set` as a sorted list.

## Where Python and JavaScript differ

- Length and slices count characters in Python, but UTF-16 units in JavaScript: use `Array.from(text)`.
- `\w`, `\d`, `\s` and `\b` know all scripts in Python. In JavaScript use `\p{L}`, `\p{N}` and the `u` flag.
- `(?i)` in Python also matches the letters ſ and K (Kelvin). JavaScript does this only with `/iu`.
- `json.dumps` writes `\u00e9` for é and puts a space after `,` and `:` unless told otherwise.
- `str(None)` is `None`, and a list becomes `['a', 'b']`.

## Approve a difference

In `approved.json`. `*` stands for anything, and `path` covers everything below it:

```json
[{ "case": "stripe/webhook/unknown event", "path": "$.status", "new": 200, "step": "8",
   "reason": "Stripe repeats an event until it gets a 200, so unknown events are accepted." }]
```

## Add or change cases

Edit the exporter in `python/`, run `node parity/functions/run.mjs --record`, and look at `git diff`:
only what you meant to change may change. The exporter runs without network or database.
