# TeamFlow end-to-end tests

Playwright drives the real stack through a browser: Next.js, then NestJS, then Postgres (migrated by
Prisma). Nothing is mocked, so an agent cannot pass these tests by faking its own mistakes. This is
Phase 2 of the factory plan.

- **Every PR** runs the `@smoke` journeys and the screenshot checks (`.github/workflows/e2e.yml`).
- **Every night** (03:00 UTC) the full suite runs against `main`.

## Critical user journeys

These are the paths that must never break. A change that breaks one is a release blocker.

| # | Journey | Test | Runs |
|---|---|---|---|
| 1 | A new user signs up and lands on the dashboard | `accounts.spec.ts` | every PR |
| 2 | A signed-out visitor is sent to the login page | `accounts.spec.ts` | every PR |
| 3 | A user signs in, signs out, and stays out | `accounts.spec.ts` | every PR |
| 4 | A wrong password does not sign anyone in | `accounts.spec.ts` | nightly |
| 5 | A user creates a project and finds it by search | `projects.spec.ts` | every PR |
| 6 | Another organization never sees a team's project | `projects.spec.ts` | nightly |
| 7 | A user adds a ticket to a project and finds it | `tickets.spec.ts` | every PR |
| 8 | Only platform staff can see or change the queues | `queues.spec.ts` | every PR |
| 9 | An expired session is renewed without signing in again | `accounts.spec.ts` | every PR |
| 10 | A ticket with a comment, and a project with a ticket, can be deleted | `tickets.spec.ts` | every PR |
| 11 | Mentioning an agent only posts the comment; it starts no chain | `tickets.spec.ts` | every PR |
| 12 | A project without a repository explains why agents cannot run, and links to GitHub | `tickets.spec.ts` | every PR |
| 13 | After too many sign-ins, the page says how long to wait | `accounts.spec.ts` | nightly |
| 14 | Platform staff see a failed run and run it again | `queues.spec.ts` | when `E2E_STAFF_EMAIL` and `E2E_STAFF_PASSWORD` are set |
| 15 | Without an invitation link nobody gets an account, and the page says how to get one | `registration.spec.ts` | where `REGISTRATION_MODE` is `invited` |
| 16 | An invitation link makes one account in the workspace, and works once | `registration.spec.ts` | every PR |
| 17 | A link whose time is over does not work | `registration.spec.ts` | when `E2E_EXPIRED_INVITATION` holds the code of one |
| 18 | A stranger signs up and makes a ticket; agents start only after staff allow the workspace | `registration.spec.ts` | when the staff account is set |
| 19 | A workspace owner cannot see or change who may use AI agents | `registration.spec.ts` | every PR |
| 20 | The web app does not pass on the clean-up and the bots' relay | `registration.spec.ts` | every PR |
| 21 | From the team page to an agent's calendar, with the keyboard, before its first work | `contributions.spec.ts` | every PR |
| 22 | Agents do a ticket; the calendar and the list show exactly that work | `contributions.spec.ts` | with the stand-ins (below) |
| 23 | Where Clerk is the only way in: a person signs up, signs out of both, stays out, and comes back | `clerk.spec.ts` | with the stand-in for Clerk (below) |
| 24 | There, no page asks for a password and the API takes none | `clerk.spec.ts` | with the stand-in for Clerk |
| 25 | Somebody TeamFlow refuses reads why, and can choose another Clerk account | `clerk.spec.ts` | with the stand-in for Clerk |
| 26 | An invitation link leads to Clerk with the address, and the person accepts in TeamFlow | `clerk.spec.ts` | with the stand-in for Clerk |
| 27 | A TeamFlow session that ended is renewed from the Clerk session | `clerk.spec.ts` | with the stand-in for Clerk |
| 28 | The owner sends a ticket to an Orca bot; the answer is a comment, and the ticket is in review | `bots.spec.ts` | with the relay (below) |
| 29 | A relay that is switched off, not set up or has a wrong secret stops and says why | `bots.spec.ts` | with the relay |
| 30 | A ticket waits while the relay is closed or the computer offline, and then arrives once | `bots.spec.ts` | with the relay |
| 31 | Where the built-in agents are switched off, no page offers them | `bots.spec.ts` | with the relay |
| 28 | The next person in the same tab sees nothing of the one before, and somebody else signing in to Clerk ends the TeamFlow session of the person before | `clerk.spec.ts` | with the stand-in for Clerk |
| 29 | A first sign-in that arrives several times at once makes one account | `clerk.spec.ts` | with the stand-in for Clerk |

Not covered yet:
- **The real Clerk.** Its forms, the code it sends by e-mail, Google, GitHub and Apple, and its own sessions need the real service.
- **The live reasoning feed of the agent swarm (SSE).** It needs a language model, which CI does not have. Journey 22 runs the swarm on your computer, with the stand-ins.
- **Adding a custom AI agent and running a ticket with it.** A run needs a language model. Until a stub model can stand in here, `backend-nest/scripts/custom-agents/` checks it on a real database.
- **A real Orca bot.** Journeys 28 to 30 run the real relay in practice mode, which answers itself and messages no bot.
- **"Too many runs".** The server refuses a run only when others are at work, and those need a language model.
- **Purging failed runs.** It discards the failed runs of every workspace; `backend-nest/scripts/custom-agents/queues.check.mjs` checks it on a throwaway database.
- **Billing.** This needs a payment provider in test mode.

## Screenshot checks

`visual.spec.ts` compares full-page screenshots, with a 1% pixel tolerance, animations off, and per-run
details like the user's name masked.

- **First run of a new screen**: there's no baseline yet, so the test records one and passes. CI
  uploads it as the `visual-baselines` artifact.
- **Starting the comparison**: download that artifact and commit its files under
  `e2e/tests/__screenshots__/linux/`. From then on, any visual change fails the check, and the
  `playwright-report` artifact shows the expected image, the actual image and the diff.
- **Intended change**: delete the old baseline, let CI record a new one, and commit it.

Baselines are per platform (fonts render differently), so CI only compares against the `linux` ones.

## Running locally

1. Start TeamFlow as usual (Postgres, `npm run db:setup` and `npm run db:migrate` in `backend-nest`, NestJS on 8001, Next.js on 3000).
2. Run:

```bash
cd e2e
npm ci
npx playwright install chromium
npm run test:smoke                                  # or: npm test
E2E_BASE_URL=http://localhost:3000 npm test         # if the app runs elsewhere
```

On a laptop add `-- --workers=1`. Two browsers drawing at once can slow a sign-in past its 10 seconds.

Most tests sign up, so the API needs `REGISTRATION_MODE=open`. Where it is `invited`, run only
`npx playwright test registration`; the staff account then sends the invitations.

### With agents that really work

`node e2e/with-stand-ins.mjs` (from the repository root) builds and starts a TeamFlow of its own, with the
stand-ins for GitHub and the language model from `parity/`, runs the journeys on it and removes it again.
Nothing leaves your computer. It needs Docker and the ports 18400 and 18401, and takes the arguments of
`playwright test`, such as `contributions`.

### With Clerk as the only way to sign in

It uses ports 18400 and 18401. When another workspace uses them, set `E2E_PORT=18420`: that port and the next one are
taken instead. On a computer that is busy or short of memory add `--workers=2`; eight browsers at once can freeze it, and
then every journey runs out of time together.

`node e2e/with-stand-ins.mjs --clerk` does the same with `PASSWORD_SIGN_IN=off` and a stand-in for Clerk
(`stand-in-clerk.mjs`): invented keys and people, and a small script in the place of Clerk's. The browser still sees
Clerk's address, so the content rules are checked too, and the API checks the tokens as it checks real ones. It builds
the web app with an invented key, so a later run without `--clerk` must build again. `--clerk-claims` runs the same
journeys without Clerk's secret key: the session token says who signs in (`CLERK_SESSION_CLAIMS=on`).

`node e2e/with-stand-ins.mjs --bots` runs journeys 28 to 31: the built-in agents are off, the setup command makes the seats for the bots,
and the tests start the real relay of `scripts/online/bot-relay.mjs` in practice mode, with a home folder of its own. It needs `uv`.

Every test creates its own throwaway account (`e2e-<id>@example.test`) with a random password, so
the suite can run against any non-production database without cleanup. Never run it against
production.
