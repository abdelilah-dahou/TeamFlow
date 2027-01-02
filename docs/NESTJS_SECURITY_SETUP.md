# Authentication and agent bridge setup

Set `JWT_SECRET` and `JWT_REFRESH_SECRET` to distinct random values of at least
32 characters. The API refuses to start with missing secrets or the previous
TeamFlow defaults. For example, generate each value separately with:

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

For the root development Docker Compose stack, put `JWT_SECRET`,
`JWT_REFRESH_SECRET`, and a separately generated `DJANGO_SECRET_KEY` in the
root `.env`. Compose passes `DJANGO_SECRET_KEY` to Django and its worker, and
to NestJS as `PYTHON_AI_JWT_SECRET`. Do not commit these values.

When running the services separately, set `PYTHON_AI_JWT_SECRET` in NestJS to
Django's SimpleJWT signing key (`SECRET_KEY` unless overridden). The bridge
uses HS256 and short-lived access tokens identifying the authenticated caller.
Both services must use the same user database. Django still checks the user's
active status, role and organization before queuing agent work.

Agent dispatch returns HTTP 202 only after Django confirms acceptance. Missing
bridge configuration, upstream errors and timeouts return errors; NestJS does
not create simulated execution records or automatically retry. After a timeout,
check traces before retrying because Django might already have queued the job.
Agent status is now authenticated and reflects Django's runtime checks.

## Who may make an account, and who may use the AI keys

| Setting of the API | Values |
|---|---|
| `REGISTRATION_MODE` | `invited` (also when empty or mistyped): an account needs a one-time link, which an owner or admin gets on the team page when they invite somebody. It works for that address, once, for 7 days; the database keeps only a hash. `open`: anybody may sign up. |
| `PASSWORD_SIGN_IN` | `on` (also when empty): people sign in with e-mail and password, and with Clerk where it is set. `off`: only with Clerk. The API then refuses signing in, registering, making accounts, changing a password and Keycloak with 403, ends every session of an account that is not linked to Clerk, and does not start unless Clerk is set completely. Another value does not start either. |
| `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY` | Both, of one Clerk application, or neither. The secret one may be left out with `CLERK_SESSION_CLAIMS=on`. The web app needs the publishable one too, as `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` when it is built, and never the secret one. |
| `CLERK_SESSION_CLAIMS` | `on`: without the secret key, the API takes `email`, `email_verified` and `name` from Clerk's signed session token. They must be added in Clerk first ([how, and what is lost](GOING_ONLINE.md#clerk)). With the secret key set, the API asks Clerk instead. |
| `CLERK_AUTHORIZED_PARTIES` | The addresses of the web app whose Clerk sessions count. Online exactly one. |
| `AI_ACCESS_MODE` | `approved` (also when empty or mistyped): only workspaces that platform staff switched on at **AI access** (`/ai-access`) may start agents. `all`: every workspace may. |
| `AGENT_MAX_RUNS_PER_DAY` | The most runs one workspace may start in a day, 50 unless set. `AGENT_MAX_RUNS_PER_WORKSPACE` and `AGENT_MAX_RUNS` limit how many work at the same time. |

`GET /api/auth/registration` tells the web app what it may offer: `registration` and `password_sign_in`.

With Clerk, an account needs a verified e-mail address. Signing out of TeamFlow also ends the Clerk session. Blocking a
person in Clerk stops their next sign-in, but does not end a TeamFlow session they already have. An invited person
signs up with Clerk, with the invited address, and then accepts the invitation in TeamFlow.

With `invited`, only platform staff can make more workspaces; with `open`, a person can make three. The first admin's
workspace may use agents from the start. Stopping a workspace refuses new runs and lets runs at work end.

## Accounts and sessions

Without an invitation link, every new registration founds its own workspace and becomes its CEO; the request
cannot choose a role or join an existing workspace. Organization, account and
membership creation use one transaction. People hold only the CEO, Admin or
Member workspace roles; specialist roles belong to AI agent seats, which cannot
sign in. Joining another workspace requires an invitation that the person
accepts.

New and changed passwords use Django's PBKDF2-SHA256 format. Existing NestJS
bcrypt hashes remain supported by NestJS. Unsupported password formats fail
closed and require a password reset; there are no plaintext or fixed-password
fallbacks. Django's default password configuration does not verify old raw
NestJS bcrypt hashes, so those accounts need a password change for Django login.

Changing signing keys invalidates existing sessions. Old NestJS tokens without
an explicit access/refresh token type are also rejected; users must log in again.

**Update 2026-09-16:** sessions are now registered in Django's token blacklist
tables. Access tokens last one hour and carry a session id; refresh tokens are
single-use, and replaying one ends every session of the user. Logout ends the
current session and a password change ends all sessions (the caller receives a
new one). Tokens issued before this change are rejected once. The web app routes
all `/api` traffic to NestJS; see [the pre-production runbook](PREPROD_RUNBOOK.md).

Validation from `backend-nest`:

```powershell
npm ci
npx prisma generate
npm test
npm run build
npm run lint
```

The regression tests mock database and HTTP boundaries. They do not substitute
for a live PostgreSQL, Django and Celery integration test.

## Additional access checks

Task lists, task details, comments, activity feeds and agent traces enforce
organization and project visibility. Ordinary members can edit or delete only
tickets they created or are assigned. QA result fields require QA or privileged
access, and dedicated QA actions require an accessible ticket in the QA stage.

Task assignees and project members must belong to the caller's organization.
Project membership replacement and project field updates use one nested Prisma
write. Personal plan items require a visible task; focus sessions can reference
only the caller's plan items in their current organization.

NestJS deployments and rollbacks are forwarded to Django, which hands them to the
configured deploy hook and records only provider-reported results; without a hook
they return HTTP 503. SEO audits fetch the page from NestJS with an outbound guard
that blocks private and internal addresses. Existing historical records are retained.
Mock billing requires both `ALLOW_MOCK_BILLING=true` and `NODE_ENV=development`
or `NODE_ENV=test`; it is always disabled in production. Responses explicitly
identify simulated billing with `mock: true`.

These changes are in the NestJS API. Django's deployment/SEO implementations and
the frontend's default Django routing have not been migrated by this patch.

Additional verification commands:

```powershell
npm run test:e2e
npm run test:django-compat
```

The HTTP suite automatically builds and tests the compiled NestJS application
with a mocked database. The Django compatibility check automatically builds,
then runs against the Django libraries in the running `teamflow-backend`
container (override with `DJANGO_TEST_CONTAINER`). It uses synthetic passwords
and a temporary signing key to verify password and SimpleJWT compatibility.
It does not write database records or enqueue any work.
