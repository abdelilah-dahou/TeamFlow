# TeamFlow

[![Frontend Pipeline](https://github.com/abdelilah-dahou/TeamFlow/actions/workflows/frontend.yml/badge.svg?branch=main)](https://github.com/abdelilah-dahou/TeamFlow/actions/workflows/frontend.yml?query=branch%3Amain)
[![Backend Pipeline](https://github.com/abdelilah-dahou/TeamFlow/actions/workflows/backend.yml/badge.svg?branch=main)](https://github.com/abdelilah-dahou/TeamFlow/actions/workflows/backend.yml?query=branch%3Amain)

TeamFlow keeps the projects, tickets, reviews and releases of a software team in one workspace. The owner can
also hand a ticket to an AI bot that runs on their own computer, and get its answer back as a comment.

**It is online at <https://teamflow-psi-ten.vercel.app>, as a private try-out.** Sign-in runs on Clerk's development
keys, the hosting is on free plans and there are no backups, so do not put anything important in it. A new design is being made.

![A project board with invented tickets](docs/images/board.png)

## What works today

- **Projects and tickets.** Each project has a board: to do, in progress, in review, QA, done. Tickets have a
  priority, a due date, an assignee, comments and a history.
- **A QA step.** A ticket in QA is approved or sent back, with the reason on the ticket.
- **Workspaces and people.** Everybody who signs up gets a workspace of their own, and can invite others by link.
  One workspace cannot see another's projects.
- **Pulse.** A plan for the day, made from your tickets, with a focus timer and notes.
- **Orca bots.** In the owner's workspace, **Send to the bot** on a ticket gives it to a bot in
  [Orca](docs/BOT_RELAY.md) on the owner's computer. The answer comes back as a comment and the ticket waits for review.
  A bot's answer never closes a ticket.

Switched off online:

- **The built-in AI agents**, which plan, write and test code. They are in the code, but need a paid model key.
- **Payments.** No payment provider is connected.

| A ticket | Pulse |
|---|---|
| ![An open ticket](docs/images/ticket.png) | ![The plan for the day](docs/images/pulse.png) |

The pictures come from a local copy with invented data.

## How it is built

```mermaid
flowchart LR
    Browser --> Web["Web app<br/>Next.js on Vercel"]
    Browser -. sign-in .-> Clerk
    Web --> API["API<br/>NestJS and Prisma on Vercel"]
    API --> DB[("Postgres<br/>on Supabase")]
    API -. checks sign-ins .-> Clerk
    Relay["Relay on the owner's computer"] -->|asks for tickets, brings answers| API
    Relay <--> Bots["Orca bots"]
```

- The browser never talks to the database. Everything goes through the API.
- Online, Clerk is the only way to sign in. A local copy uses e-mail and password unless you add Clerk keys.
- The relay only makes calls outwards, so the owner's computer needs no open port. The bots use the owner's own
  AI subscriptions, not a model key in TeamFlow.

| Folder | What is in it |
|---|---|
| `frontend/` | The web app: Next.js 16, React 19, Tailwind CSS |
| `backend-nest/` | The API: NestJS 12, and the database schema and migrations in `prisma/` |
| `cli/` | The `teamflow` command and the relay to the Orca bots, in Python |
| `e2e/` | Browser tests of the most important journeys |
| `parity/` | Proof that the new API answers as the old one did |
| `scripts/online/` | The commands that put TeamFlow online |
| `backend/` | **The old version, in Django.** It is not online. It stays as the reference for `parity/` |

`docker-compose.yml`, `docker-compose.local.yml`, `docker-compose.prod.yml`, `nginx/`, `deploy-receiver/` and `.railway/`
also belong to the old version.

## Start it on your computer

You need Docker with Compose, and Node.js 22.

```bash
git clone https://github.com/abdelilah-dahou/TeamFlow.git
cd TeamFlow
node scripts/next-env.mjs
```

The last command writes `.env.next` with new random passwords. Add these two lines to that file, so that you can make
an account and see the same pages as online:

```ini
REGISTRATION_MODE=open
AGENT_RUNS_ENABLED=false
```

Then start it. The first time takes some minutes, because it builds everything.

```bash
docker compose -f docker-compose.next.yml --env-file .env.next up -d --build
```

Open <http://localhost:3200> and choose **Sign up**. The API answers at <http://localhost:8101/api/health>.

To stop it and keep your data:

```bash
docker compose -f docker-compose.next.yml --env-file .env.next stop
```

`docker-compose.next.yml` lists the other settings. To use the bots, follow [docs/BOT_RELAY.md](docs/BOT_RELAY.md).

## Run the tests

The web app:

```bash
cd frontend
npm ci --legacy-peer-deps
npm run lint
npm test
npm run build
```

The API. The comparison with the old version needs Docker:

```bash
cd backend-nest
npm ci --legacy-peer-deps
npx prisma generate
npm run lint
npm test
npm run test:e2e
cd ..
node parity/routes/run.mjs
```

The browser tests. This starts a TeamFlow of its own and removes it again, and needs Docker:

```bash
npm ci --prefix frontend --legacy-peer-deps
npm ci --prefix backend-nest --legacy-peer-deps
npm ci --prefix e2e
cd e2e
npx playwright install chromium
cd ..
node e2e/with-stand-ins.mjs --workers=2
```

GitHub has one pipeline for the web app and one for the API. Each checks, tests and builds its side, and publishes its images from `main`.
A pull request that changes only one side skips the heavy jobs of the other. Neither pipeline puts anything online.

GitHub runs these checks and more on every pull request. [CLAUDE.md](CLAUDE.md) has the full list and the rules for the
code, and [e2e/README.md](e2e/README.md) the journeys.

## Going online

The web app and the API are two projects on Vercel, and the database is on Supabase. Merging into `main` does not put
anything online. A command on the owner's computer does, after the owner says yes: it changes the database, puts the
API online, then the web app, and checks the result from outside. Setup, every setting and the way back are in
[docs/GOING_ONLINE.md](docs/GOING_ONLINE.md).

## Where to read more

| Document | What it is about |
|---|---|
| [docs/GOING_ONLINE.md](docs/GOING_ONLINE.md) | Putting TeamFlow online, its settings, and going back |
| [docs/BOT_RELAY.md](docs/BOT_RELAY.md) | Tickets for the Orca bots, and what protects the owner's computer |
| [backend-nest/prisma/README.md](backend-nest/prisma/README.md) | The database and how to change it |
| [docs/NESTJS_SECURITY_SETUP.md](docs/NESTJS_SECURITY_SETUP.md) | Accounts, sessions and who may use AI |
| [cli/README.md](cli/README.md) | The `teamflow` command. It signs in with a password, so it works with a local copy but not with the site |
| [STYLE_GUIDE.md](STYLE_GUIDE.md) | Colours, type and components of the web app |
| [CLAUDE.md](CLAUDE.md) | Rules for people and AI agents who change the code |

Documents that start with "This describes the old version" are kept for reference only.
