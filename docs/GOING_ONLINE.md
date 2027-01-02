# Going online, and going back

**Part 1 is for the owner: one page, five steps.** Part 2 is for us, who do everything else.

# Part 1. For the owner

You decide and you approve. We do the rest. We never ask
for a password or a key in a chat.

Decided already: a private try-out on the free plans, without publishing the code. Anybody may register.
Everybody signs in with Clerk, and TeamFlow itself takes no password online. There is no Gemini key: the built-in AI
agents stay off, and the work is done by **your own Orca bots** on this computer (both decided on 2 January 2027).

### 1. Let TeamFlow know who signs in, and say yes

Choose **one** of two ways. The first needs no secret key.

**Without a secret key:**

1. Open [the Sessions page of Clerk](https://dashboard.clerk.com/~/sessions), for your application. Under **Customize session token**, put this in
   the **Claims** editor and click **Save**:

   ```json
   {"email": "{{user.primary_email_address}}", "email_verified": "{{user.email_verified}}", "name": "{{user.full_name}}"}
   ```

2. Tell us it is saved. We cannot see it from here.

**You should see:** the same text still there after you reload the page.

**Or with the secret key**, which tells TeamFlow also when you blocked somebody:

1. At [dashboard.clerk.com](https://dashboard.clerk.com), open your application, then **Configure > API keys**. Copy the **secret key** (it starts with `sk_test_`).
2. Open [this form at Vercel](https://vercel.com/asta-builds-projects/teamflow-api/settings/environment-variables?create=1&key=CLERK_SECRET_KEY&envs=production&type=secret). `CLERK_SECRET_KEY`,
   **Production** and **Secret** are filled in already. Paste the key as the value and click **Save**. A phone is enough.

**You should see:** `CLERK_SECRET_KEY` in the list, for Production only. Nobody can read it there, not even we.


We show you a list of everything that will be made, and where. If you agree, answer: **"Yes, go online."**

**You should see:** after about 10 minutes, our message with the address of your site.

### 2. Make your own account

Open the address we send you, choose **Sign up** and then **Sign up with Clerk**. Clerk sends a code to your e-mail. Then tell us
that e-mail address and the time, never a password or a code. We make that account the owner. After our message,
sign out and in again.

**You should see:** **AI access** in the menu, and your six bots under **People & bots**.

Your account can now give work to bots on your own computer. So switch on a second step for signing in (an authenticator app or
a passkey) for it, in your account at Clerk and at Google or GitHub if you sign in with them.

### 3. Look around

**You should see:** your workspace, without any project. Sign out once: the site must stay signed out. Tell us what is not right.

### 4. Start your bots, and send the first ticket

We open a folder for you. Double-click **bot-relay**. Orca must be open on this computer. A terminal opens inside Orca, called
"TeamFlow bots". Leave it open: it carries the tickets to your bots and their answers back.

**You should see** in that terminal, and again every 15 minutes: `Running. TeamFlow answers.`

Then, on the site, make a project and a small ticket, and open it. Click a bot, **Send to the bot**, read what it will get, and
confirm. Send no passwords, keys or private data.

**You should see:** within about a minute, that the bot has the ticket. Later its answer is a comment, and the ticket is
in review. Nothing is merged, released or closed by an answer: you decide that.

The bots use the AI subscriptions you already have in Orca, and their limits. At most ten tickets go out in an hour.

| What happens | What it means |
|---|---|
| The computer is off or asleep, Orca is closed, or the terminal is closed | The site works, but the bots get nothing. A ticket waits one hour; then it says that it was not fetched, and you can send it again |
| You start the computer again | Open Orca and double-click **bot-relay** again. It does not start by itself. Answers from before then arrive |
| The terminal says that TeamFlow cannot be reached | Look at the internet connection. It tries again by itself, and says `It works again.` |
| The terminal says that TeamFlow refused it | The bots are switched off on the site, or the secret changed. Tell us |
| You want it to stop | Click into that terminal and press Ctrl+C. A bot that has a ticket already goes on; stop that one in Orca |

### 5. Before real users come: two switches in Supabase, and a domain

Not needed for the private try-out. **They must be changed before you invite anybody from outside.**

1. Open [the Data API page](https://supabase.com/dashboard/project/mghwveazjsjnomyycdlg/integrations/data_api/overview). Switch **Enable Data API** **off**.
2. Open [the database settings](https://supabase.com/dashboard/project/mghwveazjsjnomyycdlg/database/settings). Under **SSL Configuration**, switch
   **Enforce SSL on incoming connections** **on**.

**You should see:** the first switch grey, the second one green. Tell us, and we check both from outside.

Clerk now runs with **development keys**: its forms say "Development mode", and it allows only few users. Production keys need
a domain of your own, because [Clerk does not accept a vercel.app address](https://clerk.com/docs/guides/development/deployment/vercel). Buy one before you invite anybody, and tell us.

You also need then: a paid Supabase plan (the free one makes no backups), and Vercel Pro if anybody pays
you or you use TeamFlow for business ([Vercel's rule](https://vercel.com/docs/plans/hobby)).

### If you are not at this computer

Steps 1 to 3 work from a phone. Your bots get tickets from there too, as long as the terminal of step 4 is open on this computer.

### If something goes wrong

| What | What you do |
|---|---|
| A bot does something strange, or a ticket went out that you did not send | Press Ctrl+C in the terminal "TeamFlow bots", stop the bot in Orca, and tell us |
| A strange account signs in, or Clerk's secret key was seen | At [dashboard.clerk.com](https://dashboard.clerk.com), block the person under **Users**, or make a new secret key and put it on Vercel again (step 1). Then tell us |
| The site says it cannot reach its database after a quiet week | Open [the project](https://supabase.com/dashboard/project/mghwveazjsjnomyycdlg) and click **Resume project** |
| Everything must stop now | At [vercel.com/dashboard](https://vercel.com/dashboard), open **teamflow**, then **Settings > General > Pause Project**. Do the same for **teamflow-api** |
| Anything else | Tell us. We can go back to the version before, or take everything down |

---

# Part 2. For us

All commands run in the top folder of the repository.

## The one command

| Command | What it does |
|---|---|
| `node scripts/online/go-online.mjs --plan --private-try-out` | Shows everything that would be made or changed, and where. Changes nothing |
| `node scripts/online/go-online.mjs --yes-go-online --private-try-out` | Does all parts, in order. **Only after the owner said yes** |
| `... --yes-go-online --private-try-out api web outside` | Does only these parts |
| `node scripts/online/make-owner.mjs --list` | Shows who has registered: id, e-mail, workspace, time, and whether the account is linked to Clerk. Changes nothing |
| `node scripts/online/make-owner.mjs --account <id>` | Makes exactly this account the owner |
| `node scripts/online/make-bots.mjs --plan --account <id>` | Shows which seats for the Orca bots would be made, in the owner's own workspace. Changes nothing |
| `node scripts/online/make-bots.mjs --account <id>` | Makes the missing ones |
| `node scripts/online/go-online.mjs --yes-go-online relay-on` (or `relay-off`) | Opens or closes the way to the bots for that workspace, and puts the same version of the API online again. No option goes with it |
| `node scripts/online/bot-relay.mjs --practice` | Starts the relay on this computer, but answers tickets itself and messages no bot |
| `node scripts/online/bot-relay.mjs` | The real relay, in a terminal inside Orca. `bot-relay.cmd` opens that terminal and starts it |
| `... --yes-go-online agents-on` (or `agents-off`) | Only if the owner wants the [built-in agents](#if-the-owner-wants-the-built-in-agents-later) one day |
| `node scripts/online/undo.mjs --list` | Lists what these commands made |
| `node scripts/online/undo.mjs` | Asks in a real terminal, then removes only that |

Leave `--private-try-out` out as soon as the owner has changed the two switches and Clerk has production keys. Without it
an open switch or a development key of Clerk stops everything. With it both are a warning, but reading any data or a list of tables from
outside still stops everything.

### Clerk

Clerk is the only way to sign in: `PASSWORD_SIGN_IN=off` makes the API refuse every password way in, and it does not start
unless Clerk is set completely. It needs the publishable key, and then the secret key or the claims, all from one Clerk application:

- **Publishable key** (`pk_...`): public, it stands in every page. Put it in `clerk.env` in `.teamflow-online` as
  `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`. The command sends it to both projects and reads Clerk's address from it.
- **Secret key** (`sk_...`): only the owner adds it, on Vercel, to `teamflow-api`. The command looks whether it is there for
  Production, and never reads, sends or changes it. The web app needs none, so there it must not be.
- **Or the claims**, without a secret key: the owner adds them in Clerk (step 1), and then we add the line
  `CLERK_SESSION_CLAIMS=on` to `clerk.env`. Nobody can see from here whether they are there. Without them a sign-in
  ends with a message that names them. When the secret key is on Vercel too, the API uses the key.

What is lost without the secret key, because the API then asks Clerk nothing:

| | With the secret key | With the claims |
|---|---|---|
| Somebody blocked or deleted in Clerk | Refused at the next sign-in, at once | Clerk ends their sessions and gives no new token. One they have still works for up to two minutes |
| An address that changed just before the first sign-in | The new one counts at once | The token can be a minute old |
| "Verified" | Is asked for the main address itself | Clerk says only that the person has **a** verified address. Its API makes only a verified address the main one, so never make or import users in Clerk with an unverified one |
| The picture, and the user name when there is no full name | Taken from Clerk | Not taken; the first part of the address is the name |
| `MCP_ENABLED=true` (off online) | Possible | Needs the secret key |

Keep **Verify at sign-up** on in Clerk (**User & authentication > Email**; it is on by default). With the claims TeamFlow
trusts it, and without it nobody has proved their address. Clerk's own test addresses (`name+clerk_test@...`) have a code
that everybody knows, so TeamFlow refuses them.

The same in both ways: TeamFlow asks Clerk only when somebody signs in. Blocking a person in Clerk does not end the TeamFlow
session they have, and an address changed in Clerk later does not change the one in TeamFlow.

The command stops before it changes anything online when there is no publishable key, or neither the secret key nor the claims, when `clerk.env` holds a secret key, for a
development key without `--private-try-out`, and for a production key on a `vercel.app` address. Only on the very first run the API
project must be made before the owner can add the secret key; then it stops after `projects`.

Not checked before going online: whether the secret key belongs to the same application. If it does not, every sign-in
ends with "Unable to resolve Clerk user". If it is not a secret key for development at all, the build of the API fails
and `api` stops; what was online stays online. Then the owner adds the right one and `api web outside` run again.

**When Clerk replaces the passwords of a site that is already online:**

- Every session that began with a password ends as soon as the new API is online. Nobody can sign in until the web app
  follows some minutes later. If the web app fails, run `web outside` again, or put the API back.
- Before that, anybody could register any address. Whoever later proves such an address in Clerk gets that account, with the
  workspace and the members it has. Look at `make-owner.mjs --list` first, and tell the owner about each account nobody knows.
- Development and production keys of Clerk have different people. After a change to production keys every account that is
  already linked is refused, so first decide how those accounts are linked again.

`agents:import` and the `teamflow login` command sign in with a password, so they do not work against this site. `make-bots`
and the relay do not need them.

### The order, the first time

1. `--plan --private-try-out`, the owner's yes, then `--yes-go-online --private-try-out`. No Gemini key is asked for.
2. The owner signs up on the site with Clerk. `make-owner.mjs --list`, **compare e-mail and time with what the owner said**,
   then `--account <id>`. Clerk has verified the e-mail of an account that says `Clerk linked`; others are refused. It
   refuses an agent, a workspace that somebody else made, and a second owner without `--second-owner`. It never touches a password.
3. `make-bots.mjs --plan --account <id>` with the same number, read it, then the same without `--plan`.
4. `go-online.mjs --yes-go-online relay-on`.
5. `bot-relay.mjs --practice` in any terminal, and one ticket on the site: the practice answer arrives as a comment. Ctrl+C.
6. The owner double-clicks `scripts/online/bot-relay.cmd` (their step 4).

**relay-on** makes the relay's secret once, keeps it in `relay.env` in `.teamflow-online`, and sends it to Vercel as a secret, together
with the number of the workspace that has the bots. That number comes from the database, so nobody can type a wrong one. Vercel gives a
setting only to a new version, so the API is built again there from the same commit, which takes some minutes. The web app, the tables
and all other settings stay. It refuses when another version is online than the one on this computer. At the end it asks the API whether it takes the secret.

**relay-off** goes the same way back. First of all it marks `relay.env` as off, so the relay does not start here any more, also when the
rest fails. The fastest way to stop is always Ctrl+C in the relay's terminal. Later versions keep the relay as it is, on or off.
How the relay works and what protects it: [BOT_RELAY.md](BOT_RELAY.md).

It needs, once: `npm ci --legacy-peer-deps` in `backend-nest`, `vercel login` on this computer, and a
commit without changes beside it. Vercel's command line is pinned to 69.12.0 and runs through `npx`.

| Part | What it does | Stops when |
|---|---|---|
| `owner` | Looks at the two switches, Clerk's two keys, the passwords and the certificate | One is missing, Supabase is paused, or data can be read |
| `projects` | Makes `teamflow-api` and `teamflow` on Vercel, or puts their settings right | The team is another one, a project of that name is not ours, or it is connected to Git |
| `settings` | Writes the settings files and sends them, for Production only | A setting did not arrive, a secret could be read, or a forbidden name is there |
| `check` | Builds the API here and judges the settings as Vercel will | Any line says `FAIL` |
| `migrate` | `prisma migrate deploy`, as the owner role, with the certificate checked | A migration fails |
| `access` | Checks that no table is open to the internet | One right too many |
| `api`, `web` | Sends the committed files of one folder; Vercel builds them | The build fails, or the new version does not answer |
| `outside` | Checks the finished site from outside | Any check fails |

With the Data API off, Supabase answers either "no such schema" (PGRST106) or, all the time, 503 PGRST002. The second looks
like a fault that passes, so it counts only when it comes six times in ten seconds while TeamFlow's own API online
reaches the database. Before there is such an API, the check then stops with "nothing is proven".

It stops at the first problem with one sentence that starts with `STOPPED:`. Every part can run again. A part
only starts when the ones before it have passed **for this same commit**.

Where things go is fixed in `scripts/online/lib/target.mjs`: one Vercel team, two project names, one Supabase
project. There is no option to choose another.

### Where the secrets are

`.teamflow-secrets` in the user's folder is only read: the two database passwords and the certificate. What the
commands make is in `.teamflow-online`, also in the user's folder: the settings files, and `made.json`, the list
for undo. `public.env` and `clerk.env` there hold the publishable keys of Supabase and Clerk. They are no secrets, but they stay out
of the code because secret scanners take them for one. Nothing is ever printed but names and "set". Programs get secrets through their environment or stdin,
never as arguments, and their output is cleaned.

**Keep a copy of `random.env`** in the owner's password manager, or saved GitHub and Slack connections are lost
with this computer. The owner does that, not an agent.

### After it

1. In Vercel, `teamflow-api`: **Schedules** lists `daily-cleanup`, and **Functions** shows `cdg1`.
2. Tell the owner the address, for step 2 of their page.

## Every setting

| Name | Secret | Project | Where it comes from |
|---|---|---|---|
| `DATABASE_URL` | Yes | API | The app role, through the pooler, port 6543 |
| `DATABASE_CA_CERT` | No | API | The certificate. Without it the API refuses to start |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Yes | API | Made once. New values sign everybody out |
| `INTEGRATION_ENCRYPTION_KEY` | Yes | API | Made once. **Never change it** |
| `CRON_SECRET` | Yes | API | Made once. Vercel sends it with the daily clean-up |
| `GEMINI_API_KEY` | Yes | API | Only for the built-in agents, which are off. Not asked for and not sent without one |
| `CORS_ALLOWED_ORIGINS` | No | API | The address of the web app |
| `AGENT_EMAIL_DOMAIN` | No | API | `agents.teamflow.invalid`, see below |
| `AGENT_PROTECTED_REPOS` | No | API | TeamFlow's own repositories: agents may never write to them |
| `AGENT_RUNS_ENABLED` | No | API | `false` until `agents-on` |
| `REGISTRATION_MODE` | No | API | `open`, decided by the owner. `invited`: only with an invitation link |
| `AI_ACCESS_MODE` | No | API | `approved`, decided by the owner: only workspaces they allowed use the AI keys |
| `AGENT_MAX_RUNS_PER_DAY` | No | API | `50` for each workspace, the app's own default |
| `PASSWORD_SIGN_IN` | No | API | `off`, decided by the owner: only Clerk |
| `CLERK_PUBLISHABLE_KEY` | No | API | From `clerk.env` |
| `CLERK_AUTHORIZED_PARTIES` | No | API | Exactly the address of the web app: tokens made for another site do not count |
| `CLERK_SESSION_CLAIMS` | No | API | From `clerk.env`, `off` unless it says `on`: the session token says who signs in |
| `CLERK_SECRET_KEY` | Yes | API | **Only the owner adds it, on Vercel.** The command looks whether it is there. Not needed with `CLERK_SESSION_CLAIMS=on` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | No | Web | From `clerk.env` |
| `BOT_RELAY_SECRET` | Yes | API | Made once by `relay-on`. Not sent before |
| `BOT_RELAY_WORKSPACE_ID` | No | API | The owner's workspace, from the database. `0` after `relay-off` |
| `INTERNAL_API_URL` | No | Web | The address of the API |
| `NEXT_PUBLIC_API_URL` | No | Web | Always `/api` |
| `NEXT_PUBLIC_APP_URL` | No | Web | The address of the web app |
| `NEXT_PUBLIC_AGENT_RUNS_ENABLED` | No | Web | The same as `AGENT_RUNS_ENABLED`. With `false` no page offers the built-in agents |

A new setting of the app is one line of `SETTINGS` in `scripts/online/lib/files.mjs`, and one line here.

**`agents-on` refuses a version of the app that does not read `AI_ACCESS_MODE` and `AGENT_MAX_RUNS_PER_DAY`.** Anybody
may register, so without these limits a stranger's agents would spend the owner's money.

`AGENT_EMAIL_DOMAIN` is the end of the address in the agents' commits. Names that end in `.invalid` are
[reserved for ever](https://www.rfc-editor.org/rfc/rfc2606): nobody can buy one, receive its mail, or claim on GitHub that the agents'
commits are theirs. Keep it: agents that exist already keep their old address.

Optional, added by hand in Vercel for **Production** only and as **Secret** where it is one: `OPENAI_API_KEY`,
`OPENAI_MODEL`, `GEMINI_MODEL`, and the four `STRIPE_...` names (commercial use: Vercel Pro). The command leaves them alone.

Never on Vercel: `DIRECT_URL`, `ALLOW_MOCK_BILLING`, `OUTBOUND_ALLOW_PRIVATE_HOSTS`, `ENABLE_API_DOCS`,
`AGENT_ALLOW_PLATFORM_GITHUB_TOKEN`, `LLM_FIXTURE_DIR`, `SEO_LOCAL_TARGET_REWRITES`, `TRUST_PROXY`, `CLERK_ISSUER`,
`CLERK_API_URL`, and `CLERK_SECRET_KEY` in the web project. The command stops when it finds one.

## If the owner wants the built-in agents later

They stay in the code, switched off. They need a model key, which costs money for each run:

1. The owner makes a key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) in a **new** project, and sets a **monthly spend cap**
   at [aistudio.google.com/spend](https://aistudio.google.com/spend). Google can react about 10 minutes late, so
   [a little more can be spent](https://ai.google.dev/gemini-api/docs/billing).
2. They type it once in `owner-gemini-key.cmd`, or add it at Vercel with
   [this form](https://vercel.com/asta-builds-projects/teamflow-api/settings/environment-variables?create=1&key=GEMINI_API_KEY&envs=production&type=secret). A key
   typed on Vercel always stays: later runs look at its name and date, never at its value, and do not replace it.
3. After their yes: `--yes-go-online --private-try-out agents-on`. It refuses without a key, and builds the web app again so that the pages
   offer the agents. `agents-off` is the way back.
4. One very small, real request when the key is on this computer. `<folder>` is `.teamflow-online` in the user's folder; run it in `backend-nest`:
   `node ../scripts/online/with.mjs <folder>/api.env node dist/setup/main.js check-model`. It prints `Answer: "OK"`.
5. One ticket for a text agent in a project without a repository, then one code ticket in a new, empty, private GitHub repository
   made only for this. The release waits for the owner's approval. Look at the cost together before going on.

Other workspaces stay without them until the owner clicks **Allow** under **AI access**.

## A later version

Commit, then `--plan`, the owner's yes, and `--yes-go-online`. The order is always database, API, web app, check.
So a migration may only add things, and the API must also work with the web app before it.

## Going back

| What is wrong | What we do |
|---|---|
| The new version is broken | Vercel, `teamflow`: **Instant Rollback**, then the same in `teamflow-api`. **Web app first** |
| The bots must stop | Ctrl+C in the relay's terminal, then `relay-off`. A bot that has a ticket goes on; stop it in Orca |
| The secret of the relay was seen | Delete `relay.env` in `.teamflow-online`, then `relay-on`: it makes a new one. Start the relay again |
| A migration failed halfway | Nothing after it was done, and the old version keeps running. Repair it with a new migration |
| A secret was seen | Clerk: the owner makes a new secret key and adds it on Vercel, then `api web outside`. `CRON_SECRET` or `JWT_...`: change that line in `random.env`, then the same parts. `INTEGRATION_ENCRYPTION_KEY`: first plan how people connect again |
| Everything must go | `undo.mjs`. It removes both projects and, if wanted, the settings files. **The tables stay**: they can hold people's work, and the free plan has no backup |

- A rollback changes neither the database nor the settings the old version was built with. On the free plan it goes back
  [one version](https://vercel.com/docs/instant-rollback) only, and new versions no longer go live by themselves until one is chosen
  under **Manage** on the production tile.
- Before a risky migration, make a copy of the database. Supabase Free makes [none](https://supabase.com/docs/guides/platform/backups).

## What the free plans allow (read on 1 January 2027)

| Subject | Limit |
|---|---|
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Personal, non-commercial use only. 4 hours of processor time, 1 million calls and 50,000 workflow events a month. The relay asks once a minute, about 43,000 calls a month, and more often only while there is work. At a limit the feature stops; there is no bill |
| [Vercel budgets](https://vercel.com/docs/spend-management) | Pro only. On Hobby, look at **Usage** once a week |
| [Supabase Free](https://supabase.com/docs/guides/platform/free-project-pausing) | Paused after about 7 quiet days, after an e-mail. 500 MB of data |
| [GitHub approvals](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) | Required reviewers work only in public repositories, without GitHub Enterprise |

## When the code may be public

The GitHub repository is public, and nothing of this version has been pushed. Deploying from this computer shows the
code only to the Vercel account. Once the owner says the code may be public, `.github/workflows/go-online.yml` can do
the same work from `main`, with an approval on GitHub. Set up once, under **Settings > Environments**:

1. `online-database`: **Required reviewers** is the owner, branch `main` only. Secrets: `DIRECT_URL` and `DATABASE_CA_CERT`.
2. `online`: branch `main` only. Secret: `VERCEL_TOKEN`, with an end date. Variables: `WEB_URL`, `API_URL`, `SUPABASE_URL`,
   `SUPABASE_PUBLISHABLE_KEY`, `CLERK_PUBLISHABLE_KEY` and `DATABASE_HOST` from `owner.env`; `VERCEL_ORG_ID`, `VERCEL_API_PROJECT_ID` and
   `VERCEL_WEB_PROJECT_ID` from `made.json` (`team` and the two `id`s).

That workflow uses the strict check, so the two switches must be changed and Clerk must have production keys first. Both projects stay unconnected to Git:
a push must never go online without its database change. Previews need a second Supabase project, and a way past
the sign-in that Vercel puts before previews of the API.
