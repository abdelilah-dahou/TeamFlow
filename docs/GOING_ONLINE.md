# Going online, and going back

**Part 1 is for the owner: one page, eight steps.** Part 2 is for us, who do everything else.

# Part 1. For the owner

You decide, you approve, and you give two keys that only you may know. We do the rest. We never ask
for a password or a key in a chat.

Decided already: a private try-out on the free plans, without publishing the code. Anybody may register,
but only workspaces you have approved may use your AI keys. Everybody signs in with Clerk (decided on 2 January
2027); TeamFlow itself takes no password online.

### 1. Make the Gemini key, with a limit

1. Open [aistudio.google.com/apikey](https://aistudio.google.com/apikey) and click **Create API key**. Choose a **new** project and
   call it TeamFlow.
2. Open [aistudio.google.com/spend](https://aistudio.google.com/spend), choose that project, and set a **monthly spend cap**. Start
   small, for example 10.

**You should see:** your key in the list, and your cap on the Spend page. Google can react about 10 minutes
late, so [a little more can be spent](https://ai.google.dev/gemini-api/docs/billing).

### 2. Give the key to this computer

We open a folder for you. Double-click **owner-gemini-key**. Copy the key at Google, paste it in the black
window with a right click, and press Enter. **Nothing appears while you paste. That is right.**

**You should see:** `Saved. You can close this window and tell us it is done.`

### 3. Let TeamFlow know who signs in, and say yes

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

### 4. Make your own account

Open the address we send you, choose **Sign up** and then **Sign up with Clerk**. Clerk sends a code to your e-mail. Then tell us
that e-mail address and the time, never a password or a code. We make that account the owner. After our message,
sign out and in again.

**You should see:** **AI access** in the menu.

### 5. Look around

**You should see:** your empty workspace. Sign out once: the site must stay signed out. Tell us what is not right.

### 6. Say yes to the first AI test

This is the first thing that costs money, normally a few cents. We tell you before we start, and stay with you.

**You should see:** an answer on the test ticket, and the cost at [aistudio.google.com/spend](https://aistudio.google.com/spend).

### 7. When somebody wants to use your AI keys

Anybody can register, but their agents stay off. To allow a workspace, open **AI access** in the menu and click **Allow**
next to it. **Stop** takes it back.

**You should see:** `AI on` next to that workspace, and `AI off` next to all others.

### 8. Before real users come: two switches in Supabase, and a domain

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

Say yes first (step 3). Your site goes online without the key, with the agents off. Then, from a phone or any computer,
instead of step 2 (all others work from a phone too):

**The Gemini key.** Make it with its limit (step 1). Open [this form at Vercel](https://vercel.com/asta-builds-projects/teamflow-api/settings/environment-variables?create=1&key=GEMINI_API_KEY&envs=production&type=secret).
   `GEMINI_API_KEY`, **Production** and **Secret** are filled in already. Paste the key as the value and click **Save**. Then tell us it is there.

**You should see:** `GEMINI_API_KEY` in the list, for Production only. Nobody can read it there, not even we.

The agents stay off until you say yes to step 6.

### If something goes wrong

| What | What you do |
|---|---|
| The agents cost too much or do something strange | Delete the key at [aistudio.google.com/apikey](https://aistudio.google.com/apikey). Every agent stops at once. Then tell us |
| A strange account signs in, or Clerk's secret key was seen | At [dashboard.clerk.com](https://dashboard.clerk.com), block the person under **Users**, or make a new secret key and put it on Vercel again (step 3). Then tell us |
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
| `... --yes-go-online --private-try-out agents-on` (or `agents-off`) | Switches the agents on or off, and puts the API online again |
| `... --private-try-out --key-later` | The same, without the Gemini key. For an owner who adds it on Vercel |
| `node scripts/online/make-owner.mjs --list` | Shows who has registered: id, e-mail, workspace, time, and whether the account is linked to Clerk. Changes nothing |
| `node scripts/online/make-owner.mjs --account <id>` | Makes exactly this account the owner |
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
- **Or the claims**, without a secret key: the owner adds them in Clerk (step 3), and then we add the line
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

`agents:import` and the `teamflow login` command sign in with a password, so they do not work against this site.

### An owner who is not at this computer

1. `--plan`, the owner's yes, then `--yes-go-online`, all with `--private-try-out --key-later`. The key is not sent, and the agents are off.
2. The owner signs up on the site with Clerk. `make-owner.mjs --list`, **compare e-mail and time with what the owner said**,
   then `--account <id>`. Clerk has verified the e-mail of an account that says `Clerk linked`; others are refused. It
   refuses an agent, a workspace that somebody else made, and a second owner without `--second-owner`. It never touches a password.
3. The owner adds the key on Vercel. After their yes to the first AI test: `--yes-go-online --private-try-out agents-on`. It refuses
   until the key is there for Production, and puts the API online again, because Vercel gives a new key only to a new version.

A key typed on Vercel always stays: later runs look at its name and date, never at its value, and do not replace it, also when
there is a key on this computer too. From then on `--key-later` is not needed.

It needs, once: `npm ci --legacy-peer-deps` in `backend-nest`, `vercel login` on this computer, and a
commit without changes beside it. Vercel's command line is pinned to 69.12.0 and runs through `npx`.

| Part | What it does | Stops when |
|---|---|---|
| `owner` | Looks at the two switches, Clerk's two keys, the Gemini key, the passwords and the certificate | One is missing, Supabase is paused, or data can be read |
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
2. Tell the owner the address, for step 4 of their page.

## Every setting

| Name | Secret | Project | Where it comes from |
|---|---|---|---|
| `DATABASE_URL` | Yes | API | The app role, through the pooler, port 6543 |
| `DATABASE_CA_CERT` | No | API | The certificate. Without it the API refuses to start |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Yes | API | Made once. New values sign everybody out |
| `INTEGRATION_ENCRYPTION_KEY` | Yes | API | Made once. **Never change it** |
| `CRON_SECRET` | Yes | API | Made once. Vercel sends it with the daily clean-up |
| `GEMINI_API_KEY` | Yes | API | Typed by the owner, here or on Vercel |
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
| `INTERNAL_API_URL` | No | Web | The address of the API |
| `NEXT_PUBLIC_API_URL` | No | Web | Always `/api` |
| `NEXT_PUBLIC_APP_URL` | No | Web | The address of the web app |

A new setting of the app is one line of `SETTINGS` in `scripts/online/lib/files.mjs`, and one line here.

**`agents-on` refuses a version of the app that does not read `AI_ACCESS_MODE` and `AGENT_MAX_RUNS_PER_DAY`.** Anybody
may register, so without these limits a stranger's agents would spend the owner's money.

`AGENT_EMAIL_DOMAIN` is the end of the address in the agents' commits. Names that end in `.invalid` are
[reserved for ever](https://www.rfc-editor.org/rfc/rfc2606): nobody can buy one, receive its mail, or claim on GitHub that the agents'
commits are theirs. Keep it: agents that exist already keep their old address.

Optional, added by hand in Vercel for **Production** only and as **Secret** where it is one: `OPENAI_API_KEY`,
`OPENAI_MODEL`, `GEMINI_MODEL`, the four `STRIPE_...` names (commercial use: Vercel Pro), and `BOT_RELAY_SECRET` with
`BOT_RELAY_WORKSPACE_ID` ([BOT_RELAY.md](BOT_RELAY.md)). The command leaves them alone.

Never on Vercel: `DIRECT_URL`, `ALLOW_MOCK_BILLING`, `OUTBOUND_ALLOW_PRIVATE_HOSTS`, `ENABLE_API_DOCS`,
`AGENT_ALLOW_PLATFORM_GITHUB_TOKEN`, `LLM_FIXTURE_DIR`, `SEO_LOCAL_TARGET_REWRITES`, `TRUST_PROXY`, `CLERK_ISSUER`,
`CLERK_API_URL`, and `CLERK_SECRET_KEY` in the web project. The command stops when it finds one.

## The first AI test (step 6)

1. The owner has said yes, and the spend cap is set.
2. One very small, real request. `<folder>` is `.teamflow-online` in the user's folder; run it in `backend-nest`:
   `node ../scripts/online/with.mjs <folder>/api.env node dist/setup/main.js check-model`. It prints `Answer: "OK"`.
   When the key is only on Vercel, leave this out: nobody can read it here. Step 4 is the first test then.
3. `agents-on`. The owner's own workspace is allowed from the start.
4. One ticket for a text agent, in a project without a repository.
5. One code ticket, in a new, empty, private GitHub repository made only for this. The release waits for the
   owner's approval.
6. Look at the cost together before going on.

## The owner's 6 agents (later)

**Not possible yet for the site with Clerk only**: the second command below signs in with a password. It works for a
version that takes passwords. They are in the old version on this computer, and the owner types the password in a real
terminal we open in `backend-nest`:

```
npm run agents:export -- <folder>/agents.json http://localhost:3100
npm run agents:import -- <folder>/agents.json https://<the web address>
```

The second shows each agent and asks before it saves; agents that may write code are asked about again. Then
delete `agents.json`: instructions can hold private details.

## A later version

Commit, then `--plan`, the owner's yes, and `--yes-go-online`. The order is always database, API, web app, check.
So a migration may only add things, and the API must also work with the web app before it.

## Going back

| What is wrong | What we do |
|---|---|
| The new version is broken | Vercel, `teamflow`: **Instant Rollback**, then the same in `teamflow-api`. **Web app first** |
| Agents must stop | `agents-off`. Runs that have started still end. Faster: the owner deletes the key |
| A migration failed halfway | Nothing after it was done, and the old version keeps running. Repair it with a new migration |
| A secret was seen | Clerk: the owner makes a new secret key and adds it on Vercel, then `api web outside`. Gemini: the owner makes a new key, here (then `settings check migrate access api`) or on Vercel (then `agents-on`). `CRON_SECRET` or `JWT_...`: change that line in `random.env`, then the same parts. `INTEGRATION_ENCRYPTION_KEY`: first plan how people connect again |
| Everything must go | `undo.mjs`. It removes both projects and, if wanted, the settings files. **The tables stay**: they can hold people's work, and the free plan has no backup |

- A rollback changes neither the database nor the settings the old version was built with. On the free plan it goes back
  [one version](https://vercel.com/docs/instant-rollback) only, and new versions no longer go live by themselves until one is chosen
  under **Manage** on the production tile.
- Before a risky migration, make a copy of the database. Supabase Free makes [none](https://supabase.com/docs/guides/platform/backups).

## What the free plans allow (read on 1 January 2027)

| Subject | Limit |
|---|---|
| [Vercel Hobby](https://vercel.com/docs/plans/hobby) | Personal, non-commercial use only. 4 hours of processor time, 1 million calls and 50,000 workflow events a month. At a limit the feature stops; there is no bill |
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
