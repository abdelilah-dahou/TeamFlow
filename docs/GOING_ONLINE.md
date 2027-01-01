# Going online, and going back

For the owner of TeamFlow. It covers the version without Django: a web app and an API on Vercel,
and a database on Supabase, all in Paris.

- **You** = the owner. **Us** = whoever works on the code for you, a person or an agent.
- You do everything that needs your accounts, your money or a secret. We never need to see a secret.
- "Checked by" tells you how to see that a step worked. Do not go on before it does.
- Commands run in a terminal on your computer, in the folder `backend-nest` of the repository,
  unless another folder is named. Write the path of your own settings folder instead of `<settings>`.

## 1. What the free plans allow (read on 1 January 2027)

| Subject | Free plan | What it means for TeamFlow |
|---|---|---|
| [Vercel Hobby: who may use it](https://vercel.com/docs/plans/hobby) | Personal, non-commercial use only | **Before the first paying customer, or any commercial use, you need Vercel Pro** |
| [Vercel: what is included each month](https://vercel.com/docs/plans/hobby) | 4 hours of processor time, 360 GB-hours of memory, 1 million calls, 50,000 workflow events | Enough to try it. At a limit the feature stops, in most cases until 30 days have passed. There is no bill |
| [Vercel: time limits](https://vercel.com/docs/functions/limitations) | 300 seconds for a function, [120 for a forwarded request](https://vercel.com/docs/limits) | The settings use 120 for the API and 30 for pages |
| [Vercel: rollback](https://vercel.com/docs/instant-rollback) | Only to the version just before | Older versions have to be deployed again |
| [Vercel: budgets](https://vercel.com/docs/spend-management) | Pro only | On Hobby, look at **Usage** once a week |
| [Vercel: private repositories](https://vercel.com/docs/git#using-hobby-teams) | Allowed for a personal GitHub account, not for a GitHub organization. The author of each commit must be you | Matters only if you connect GitHub |
| [Supabase Free: pausing](https://supabase.com/docs/guides/platform/free-project-pausing) | Paused after about 7 days with little use, after a warning by e-mail | The site is down until you click **Resume project** |
| [Supabase Free: backups](https://supabase.com/docs/guides/platform/backups) | No automatic backups. [500 MB of data](https://supabase.com/pricing) | For real users you want a paid plan |
| [GitHub Free: approvals](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) | Required reviewers and environment secrets work only in **public** repositories | With a private repository, use way B below: approvals would need GitHub Enterprise |

## 2. Three ways to put the code online

The GitHub repository is public. Nothing of the new version has been pushed, so nobody can see it yet.

| | A. Push a branch, connect Vercel to GitHub | B. Deploy from this computer | C. Push to `main`, start the workflow by hand |
|---|---|---|---|
| Does the code become public? | **Yes, with its whole history** | **No.** Only your Vercel account receives it | Yes, with its whole history |
| Who starts it | Every push | You, one command per project | You, one button on GitHub |
| Approval before a database change | None | You type the command yourself | Yes, enforced |
| Previews for every branch | Yes | No | No |
| Works with the free plans | Yes | Yes | Yes, while the repository is public |
| What you need | The Vercel app on GitHub | The Vercel command line, signed in | A Vercel token stored on GitHub |

**Our advice: B for the first time, C once you have decided that the code may be public.** With A a
push could go online without its database change, so both projects have it switched off
(`git.deploymentEnabled` in `vercel.json`).

If the code must stay private for good, make the repository private before the first push. Copies
that others made earlier stay public. Then keep using B.

What people load in their browser is always public, whichever way you choose. It holds no secrets.

## 3. Going online the first time (way B)

### Step 1. Decide (you)

Go through the decisions in section 9. The first three must be made before you start.

### Step 2. Lock the database (you)

At [supabase.com/dashboard](https://supabase.com/dashboard), open the project `teamflow`.

1. If it says it is paused: **Resume project**.
2. **Integrations > Data API > Settings**: switch the Data API **off**. TeamFlow does not use it.
3. **Database > Settings > SSL Configuration**: switch on **Enforce SSL on incoming connections**.
4. On the same page, download the certificate (`prod-ca-2021.crt` or similar).
5. **Settings > API Keys**: copy the **publishable** key. It is not a secret; the final check uses it.

Checked by: both switches show their new state. Step 11 proves it from outside.

### Step 3. Make the settings files (you)

In the top folder of the repository. Choose a folder outside it, in your own user folder:

```
node scripts/online/settings.mjs <settings> <the certificate file>
```

Checked by: it says `api.env: made`, `web.env: made` and `owner.env: made`, and lists what is still
empty. The random secrets are in the files already. They are never shown, and a second run changes
nothing.

Put a copy of `api.env` in your password manager. Vercel does not show a secret again, and without
`INTEGRATION_ENCRYPTION_KEY` everybody has to connect GitHub and Slack again.

### Step 4. Make the two Vercel projects (you)

The command line has to be installed or updated once; ask us if you are not sure. Then sign in and
make two empty projects. The second part sets the folder of each:

```
npx vercel@69.12.0 login
npx vercel@69.12.0 project add teamflow-api
npx vercel@69.12.0 project add teamflow
```

At [vercel.com/dashboard](https://vercel.com/dashboard), for each of the two:

1. **Settings > General > Root Directory**: `backend-nest` for `teamflow-api`, `frontend` for `teamflow`.
2. Copy the **Project ID** from the same page.
3. **Settings > Environment Variables**: **Enable access to System Environment Variables** is ticked.
   Without it, agents cannot run.
4. **Settings > Deployment Protection**: **Standard Protection**, not "All Deployments".

Copy the **Team ID** too: team **Settings > General**. On the free plan it is your personal team.

Checked by: both projects are in the list, without a deployment. Their addresses are under
**Settings > Domains**. If a name was taken, Vercel gave you a slightly different one: use that one.

### Step 5. Fill in the files (you)

Use the table in section 4. Then, in `backend-nest`:

```
npm ci --legacy-peer-deps
npm run build
node ../scripts/online/with.mjs <settings>/api.env --as-online node dist/setup/main.js check-config
```

Checked by: every line says `OK`, except one `WARN` for Migrations. It only reads: it connects to the
database but changes nothing.

### Step 6. Give Vercel its settings (you)

In each project, **Settings > Environment Variables > Add**. Paste the whole text of `api.env` into
`teamflow-api`, and of `web.env` into `teamflow`. Choose:

- Environment: **Production** only. Previews must never see these values.
- Type: **Secret** for the whole of `api.env`, **Config** for `web.env`.

Lines without a value: leave them out. **Never** paste `owner.env` into Vercel.

Checked by: the names in the list match the table in section 4, each with "Production".

### Step 7. Make the tables (you, we can sit next to you)

The two database roles exist already. Their passwords are in the secrets folder that was made for them.

```
node ../scripts/online/with.mjs <settings>/owner.env npm run -s db:migrate
node ../scripts/online/with.mjs <settings>/owner.env npm run -s db:check-access
node ../scripts/online/with.mjs <settings>/owner.env npm run -s setup:reference
```

Checked by, in this order: `All migrations have been successfully applied.`; `26 tables closed,
checked against 3 API role(s).`; `Nothing to load: 10 built-in agents and 3 plans are part of the
code.` The number of tables grows with later versions. Any other answer to the second command: stop,
and tell us.

### Step 8. Make the first admin (you, alone)

```
node ../scripts/online/with.mjs <settings>/owner.env node dist/setup/main.js first-admin
```

It asks for your e-mail, a workspace name and a password, twice. Nothing appears while you type the
password. It only works in a real terminal, and nobody can give it the password in another way.

Checked by: it says `created`. A second run says `already exists` and changes nothing.

### Step 9. Put the API online, then the web app (you)

In the top folder of the repository:

```
node scripts/online/with.mjs <settings>/owner.env node scripts/online/deploy.mjs api
node scripts/online/with.mjs <settings>/owner.env node scripts/online/deploy.mjs web
```

Only committed files of that one folder are sent, from a fresh copy. Vercel builds them. The second
command refuses to start before the API answers with the same version.

Checked by: both end with `Version ... is online at https://...`. In the Vercel project `teamflow-api`,
**Schedules** lists `daily-cleanup`, and **Functions** shows Paris (`cdg1`).

### Step 10. Sign in (you)

Open the web address and sign in with the account of step 8. Then sign out and type a wrong password
until you are refused for a while: this shows that guessing is slowed down.

Checked by: you see your empty workspace; after several wrong passwords the page tells you to wait.

### Step 11. Check from outside (you or us)

```
node scripts/online/with.mjs <settings>/owner.env node scripts/online/check.mjs
```

It signs in nowhere and changes nothing. It looks at the pages, their security headers, whether the
API, its description and its background work are closed, whether unsigned payment events and a wrong
clean-up secret are refused, whether the web app and the API are the same version, whether the Data
API is off and whether the database refuses unencrypted connections.

Checked by: `12 passed, 0 failed, 0 not checked.` If one line says `FAIL`, do not invite anybody yet.

### Step 12. Move your 6 agents (you)

While the old version still runs on this computer. In `backend-nest`:

```
npm run agents:export -- <settings>/agents.json http://localhost:3100
npm run agents:import -- <settings>/agents.json https://<your web address>
```

The first asks for your sign-in on the old version, the second for the one of step 8. The second shows
each agent and asks before it saves. It asks again for agents that may write code.

Checked by: `6 agent(s) imported.`, and all 6 are on the page **People & AI agents**. A second run says
`Nothing was changed.` Then delete `agents.json`: instructions can hold private details.

### Step 13. The first AI test, which costs money (you agree first, then we do it together)

Agents are off until now (`AGENT_RUNS_ENABLED=false`).

1. Set the spending limit of section 5 first.
2. Ask the model for one word. This is one real, very small request:
   `node ../scripts/online/with.mjs <settings>/api.env node dist/setup/main.js check-model`
3. In the Vercel project `teamflow-api`, set `AGENT_RUNS_ENABLED` to `true`, and run the `api` command of
   step 9 again. A changed setting only works after a new deployment.
4. Make one ticket in a project without a repository and start a text agent on it.
5. Make a new, empty, private GitHub repository only for this test. Connect it, start one code ticket,
   and approve the release when it asks.

Checked by: step 2 prints `Answer: "OK"`. The text ticket gets its answer. The code ticket waits for
your approval, and only then reaches `main` of the test repository. The page of your model provider
shows the cost: look at it before you go on.

## 4. Every setting

"Made by us" means: `settings.mjs` made it. **Secret** means: never in chat, e-mail, Git or a screenshot.

### `api.env`: Vercel project `teamflow-api`

| Name | Secret | Where it comes from |
|---|---|---|
| `DATABASE_URL` | **Yes** | `postgresql://teamflow_app.<project ref>:<app password>@<pooler host>:6543/postgres?pgbouncer=true`. Host: Supabase, **Connect > Transaction pooler**. The project ref is the part before `.supabase.co`. Password: the secrets folder |
| `DATABASE_CA_CERT` | No, but keep it as it is | Made by us from the certificate of step 2. Without it the API refuses to start |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | **Yes** | Made by us. They sign sessions. A new value signs everybody out |
| `INTEGRATION_ENCRYPTION_KEY` | **Yes** | Made by us. It locks the GitHub and Slack tokens people save. Never change it |
| `CRON_SECRET` | **Yes** | Made by us. Vercel sends it with the daily clean-up |
| `CORS_ALLOWED_ORIGINS` | No | The address of the web app, `https://...`, without a slash at the end |
| `AGENT_EMAIL_DOMAIN` | No | A domain you own, for the addresses in the agents' commits. Nothing is ever sent there. Choose it before the first run and keep it |
| `AGENT_RUNS_ENABLED` | No | `false` at first, `true` at step 13. It is also the emergency switch |
| `GEMINI_API_KEY` | **Yes** | [Google AI Studio](https://aistudio.google.com/apikey), in a project of its own for TeamFlow |

Only when you need them:

| Name | Secret | What for |
|---|---|---|
| `OPENAI_API_KEY`, `OPENAI_MODEL` | Key: **yes** | OpenAI instead of, or next to, Gemini. Key: [platform.openai.com](https://platform.openai.com/api-keys), in a project of its own |
| `GEMINI_MODEL` | No | Another Gemini model than the built-in choice |
| `AGENT_PROTECTED_REPOS` | No | Repositories agents may never write to, as `owner/name`, with commas. We advise TeamFlow's own |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | **Yes** | Payments, both or none. Commercial use: needs Vercel Pro |
| `STRIPE_PRICE_GROWTH`, `STRIPE_PRICE_ENTERPRISE` | No | The two prices in Stripe |
| `BOT_RELAY_SECRET`, `BOT_RELAY_WORKSPACE_ID` | Secret: **yes** | The bots on your computer, see [BOT_RELAY.md](BOT_RELAY.md) |

Never on Vercel: `DIRECT_URL`, `ALLOW_MOCK_BILLING`, `OUTBOUND_ALLOW_PRIVATE_HOSTS`, `ENABLE_API_DOCS`,
`AGENT_ALLOW_PLATFORM_GITHUB_TOKEN`, `LLM_FIXTURE_DIR`, `SEO_LOCAL_TARGET_REWRITES`, `OLLAMA_BASE_URL`,
`TRUST_PROXY`, and anything that starts with `CLERK_` or `KEYCLOAK_`. Vercel sets names that start with
`VERCEL` by itself. `deploy.mjs` sets `RELEASE_VERSION`.

To make another secret by hand, for example for the bots:
`node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`

### `web.env`: Vercel project `teamflow`

| Name | Secret | Where it comes from |
|---|---|---|
| `INTERNAL_API_URL` | No | The address of the API project, `https://...`. Without it the build stops |
| `NEXT_PUBLIC_API_URL` | No | Always `/api` |
| `NEXT_PUBLIC_APP_URL` | No | The address of the web app, for search engines and shared links |

### `owner.env`: stays on your computer

| Name | Secret | Where it comes from |
|---|---|---|
| `DIRECT_URL` | **Yes, the strongest one** | `postgresql://teamflow_owner.<project ref>:<owner password>@<pooler host>:5432/postgres`. Port **5432**, the session pooler. It can change tables |
| `DATABASE_CA_CERT`, `REQUIRE_API_ROLES` | No | Filled in by us |
| `WEB_URL`, `API_URL` | No | The two addresses, `https://...` |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | No | `https://<project ref>.supabase.co`, and the key of step 2 |
| `DATABASE_HOST` | No | The pooler host alone, without port |
| `VERCEL_ORG_ID`, `VERCEL_API_PROJECT_ID`, `VERCEL_WEB_PROJECT_ID` | No | Step 4 |

If a database password holds characters other than letters, digits, `-`, `_`, `.` or `~`, they must be
written in their `%` form inside an address. Ask us.

## 5. Spending alerts (you)

| Where | What to do |
|---|---|
| Google | In [AI Studio](https://aistudio.google.com/), page **Spend**: set a **Monthly spend cap** for TeamFlow's project. Google says it reacts after about 10 minutes, so [a little more can be spent](https://ai.google.dev/gemini-api/docs/billing) |
| OpenAI, if used | Project **Limits**: set a monthly limit, add an alert at half of it, and switch on [Enforce a hard limit](https://developers.openai.com/api/docs/guides/spend-limits). An alert alone stops nothing |
| Vercel Hobby | Nothing to pay and no alerts to set. Look at **Usage** weekly |
| Vercel Pro | **Settings > Billing > Spend Management**: set an amount and switch on **Pause production deployments** |
| Supabase Free | Nothing to pay. On a paid plan, leave the **Spend Cap** on |

## 6. A later version

Way B: steps 7, 9 and 11 again, always in this order: database, API, web app, check. The API must
therefore also work with the web version before it, and a migration may only add things.

Way C, once the code is public. Set up once (you, on GitHub, **Settings > Environments**):

1. `online-database`: tick **Required reviewers** and choose yourself. Deployment branches: `main` only.
   Secrets: `DIRECT_URL` and `DATABASE_CA_CERT`.
2. `online`: `main` only. Secret: `VERCEL_TOKEN`, from [vercel.com/account/tokens](https://vercel.com/account/tokens),
   with an end date. Variables: every line of `owner.env` that is not a secret, except
   `DATABASE_CA_CERT` and `REQUIRE_API_ROLES`.

Then, for each version: **Actions > Put online (Vercel) > Run workflow**. It stops if CI has not passed
for that commit or if nobody has to approve. It waits for your **Approve**, changes the database, checks
the access rules, deploys the API and the web app, and runs the check from outside.

Checked by: all four jobs are green.

## 7. Going back

| What is wrong | What to do | Who |
|---|---|---|
| Agents do something strange, or cost too much | Vercel, `teamflow-api`: set `AGENT_RUNS_ENABLED` to `false`, then `deploy.mjs api`. Runs that have started still end. In a hurry: delete the API key at the model provider; every agent stops at once | You |
| The new version is broken | Vercel, project `teamflow`: **Instant Rollback**. Then the same in `teamflow-api`. **Web app first, then API** | You |
| The API was fine, only a page is wrong | Instant Rollback of `teamflow` only | You |
| A migration failed halfway | Stop, deploy nothing, call us. The old version keeps running | Us |
| A secret was seen by somebody | Make a new one where it came from, change it in Vercel, deploy the API. `INTEGRATION_ENCRYPTION_KEY`: call us first | You, then us |
| Everything must stop now | Vercel, project `teamflow-api` and `teamflow`: **Settings > General > Pause Project** | You |

Checked by: the site works again. The check from outside fails its version line until both projects are
back on the same version.

Good to know:

- A rollback does not touch the database, and it brings back the settings the old version was built with.
- On the free plan you can only go back one version.
- After a rollback, new versions no longer go live by themselves. Vercel shows a **Manage** button on the
  production tile: choose the good version there. Only then does `deploy.mjs` work again.
- Your old version on this computer is not touched by any of this and can be used at any time. What people
  do online does not flow back into it.
- On Supabase Free there are no backups. Before a risky step, ask us for a copy of the database.

## 8. Previews (later, not needed to go online)

A preview is a test copy of a branch. Three things are needed first, because a preview must never use
the real database:

1. You: connect both Vercel projects to GitHub (the code is then public, see section 2).
2. You: make a second Supabase project for previews (the free plan allows two in total, counting your
   other projects), and give `teamflow-api` its own settings with Environment **Preview**. We prepare them.
3. Us: in `frontend/vercel.json`, add `"relatedProjects": ["<Project ID of teamflow-api>"]`, and in both
   files change `"deploymentEnabled": false` to `{ "main": false }`.

The web app already knows what to do then: a preview uses the API preview of its own branch, and never
falls back to the real API. Vercel supports this
[only for connected repositories, not for the command line](https://vercel.com/docs/monorepos).
Not tried yet: previews of the API are behind a Vercel sign-in by default, which also stops the web
preview. That has to be solved when previews are switched on.

## 9. What you have to decide or do, in order

| # | What | Needed for |
|---|---|---|
| 1 | Is this a private try-out (free plans) or commercial? Commercial needs Vercel Pro from the first day | Step 4 |
| 2 | May the code become public, now or later? Until you say yes, we push nothing and use way B | Step 9 |
| 3 | **Who may register?** Today anybody who finds the address can make a workspace, and their agents would spend **your** model money. Until this is decided, keep `AGENT_RUNS_ENABLED=false` after the test of step 13, or tell us to add a switch that closes registration | Step 9 |
| 4 | Lock the database (step 2) | Step 7 |
| 5 | Which domain: Vercel's free `...vercel.app`, or your own | Step 5 |
| 6 | Say yes to installing or updating the Vercel command line | Step 4 |
| 7 | Make the Gemini key in a project of its own, with a spend cap | Step 5 |
| 8 | Steps 3 to 11 | |
| 9 | Move your 6 agents (step 12) | |
| 10 | Agree to the paid test and its limit (step 13) | |
| 11 | Before real users: a paid Supabase plan, for backups and against pausing | |
