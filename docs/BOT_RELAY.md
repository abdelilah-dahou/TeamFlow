# Sending tickets to the Orca bots on your computer

A ticket assigned to a [custom AI agent](API_AND_AGENT_WORKFLOW.md#custom-ai-agents) can also go to the Orca bot
of the same name. A small relay on the bots' computer fetches the ticket, asks the bot, and brings its answer
back as a comment.

It needs no AI key and no built-in agents: it also works with `AGENT_RUNS_ENABLED=false`. It's off until you complete the setup
below, in TeamFlow and on the computer.

## What it does

1. A workspace CEO or Admin opens the ticket, assigns it to one of the bots shown there, clicks **Send to the bot** and confirms.
   Nothing else sends a ticket.
2. The relay asks TeamFlow for work once a minute, and every 15 seconds for ten minutes after a ticket and while something is wrong. It puts the ticket to the bot as a question, in a new chat.
3. The bot replies. The relay posts each reply (five at most) as a comment by the agent, and a To Do or
   In Progress ticket moves to In Review. An answer never closes or reopens a ticket.

If the relay doesn't fetch the ticket within an hour, or the bot's seat is turned off or the sender loses their role before that,
it's dropped and the ticket says so. An answer is
expected within 24 hours and accepted for 7 days.

## How you see that it runs

Look at the relay's terminal in Orca. Every 15 minutes it writes `Running. TeamFlow answers. Tickets waiting for a bot: N.` A terminal
whose last line is older than that does not run. On the ticket, "will get this ticket when the relay fetches it" that stays for more
than a minute or two says the same.

| What happens | What the relay does |
|---|---|
| No internet, or TeamFlow does not answer | Says so once, in plain words, tries again every 15 seconds, and says `It works again.` |
| TeamFlow refuses it: relay switched off, wrong secret, or the address of the web app | Says why and ends. Trying again would change nothing |
| A 403 that is not TeamFlow's own, for example from the hosting's firewall | Counts as an outage, so it tries again |
| The computer is off or asleep, or Orca or the terminal is closed | Nothing runs. A ticket that waits for more than an hour is dropped and says so; send it again |
| After a restart | **It does not start by itself.** Open Orca and start it again. Answers the bots gave in between arrive then |
| It is started twice | The second one refuses |

## How a bot can answer a process

Orca only delivers mail between addresses, and an ordinary process has none. This was checked with Orca 1.4.321:

| Where the relay runs | Can a bot answer it? |
|---|---|
| Ordinary terminal, service or scheduled task | No. Orca refuses with `no_active_sender_terminal`. |
| Terminal inside Orca | Yes. The terminal has an address, and replies carry the question's id. |
| Terminal inside Orca, with an Orca *Run* | Yes, and replies sent while the relay is closed are kept. **The relay does this.** |

- The relay sends a **question**, not a handoff. A bot answers a handoff in its own chat, where the relay can't read it.
- The relay only reads its own mailbox and marks nothing as read.
- So Orca must be open, with the relay in one of its terminals. It can't run as a Windows service.

## Safeguards

- **No open port.** The relay only makes outbound calls, to TeamFlow over `https://` or to `localhost`.
- **Its own secret.** It opens the two relay endpoints for one workspace and nothing else in the API.
- **Fixed list of bots**, in TeamFlow (`backend-nest/src/bot-relay/bots.ts`) and again in the relay
  (`cli/teamflow_cli/bot_relay.py`). The message goes to the bot's id, not to its name.
- **Untrusted ticket text.** It's passed as input data, never through a shell or a command line. In the message
  it sits between markers that change every time, and the bot is told it's untrusted.
- **Rules for the bot.** Every message tells it not to merge, deploy, delete or change settings.
- **Secrets.** A ticket that seems to contain a password or key is refused, and one in an answer is removed.
  This catches common formats, not every secret. Comments are never sent.
- **No duplicates.** One handoff per ticket at a time. The relay notes a ticket on disk before sending it, and Orca
  gets the same request id if the relay has to ask again. If the relay stops mid-send, it reports that instead of
  sending again.
- **Ten tickets an hour** at most, in TeamFlow and in the relay.

These rules are instructions, not a sandbox. A bot has the access its owner gave it, and a cleverly written ticket
could still mislead it. Read a ticket before sending it, and give the bots only the access they need.

On a public site, two accounts reach this computer:

- **Everybody who may send tickets** in the one workspace: its CEO and its Admins, and platform staff. Whoever takes over such an
  account can give your bots work. Use a second step for signing in, and make few Admins.
- **Whoever controls the API or its settings on Vercel.** The relay believes the server about what was sent. It still messages only the
  six bots of its own list, at most ten tickets an hour, always with the rules and as untrusted text. But it could be any ten texts.

## TeamFlow online

For the site that `scripts/online` runs ([GOING_ONLINE.md](GOING_ONLINE.md#the-order-the-first-time)), leave out the setup below. Three commands do it:

```bash
node scripts/online/make-bots.mjs --plan --account <id>        # then without --plan: the seats for the six bots
node scripts/online/go-online.mjs --yes-go-online relay-on     # makes the secret, and opens the relay for that workspace
node scripts/online/bot-relay.mjs --practice                   # then without --practice, in a terminal inside Orca
```

- Double-click `scripts/online/bot-relay.cmd` instead of the last one: it opens the terminal inside Orca and starts the relay there.
- It needs [uv](https://docs.astral.sh/uv/), which runs the CLI of this folder with exactly the packages it was tested with (`cli/uv.lock`).
- The secret is in `relay.env` in `.teamflow-online`. It is never shown, never an argument and never in the environment, which Orca would inherit.
- `go-online.mjs --yes-go-online relay-off` closes it again.
- A new secret: delete `relay.env`, run `relay-on`, and start the relay again.

## Another bot

1. Add it to `BOTS` in `backend-nest/src/bot-relay/bots.ts` and to `BOTS` in `cli/teamflow_cli/bot_relay.py`, with its exact name in
   Orca. A test compares the two lists. The database does not change.
2. Bring that version online, run `make-bots` again (it only adds the missing seat), and start the relay again.

## Setup for any other TeamFlow

### 1. TeamFlow

Make a secret:

```bash
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Set both in `.env.next`, then recreate the `api` container of `docker-compose.next.yml`:

| Setting | Value |
|---|---|
| `BOT_RELAY_SECRET` | The secret, at least 32 characters |
| `BOT_RELAY_WORKSPACE_ID` | The TeamFlow workspace's id (`GET /api/organizations/`) |

The workspace needs agents created with these names. Renaming one later changes nothing. `node dist/setup/main.js make-bots --plan --account <id>`
in `backend-nest` makes them for the owner's own workspace, with `DIRECT_URL` set.

| Agent in TeamFlow | Bot in Orca |
|---|---|
| Abdelilah | Abdelilah |
| Asta | Asta |
| audit | audit |
| identity hub | identity hub |
| selfclick | selfclick |
| software factory | software factory |

### 2. The bots' computer

```bash
uv tool install ./cli        # or: pipx install ./cli
```

Copy `cli/bot-relay.env.example` to `bot-relay.env` in the CLI's settings folder (`%APPDATA%\teamflow` on Windows,
`~/.config/teamflow` on Linux, `~/Library/Application Support/teamflow` on macOS). Then fill in `TEAMFLOW_URL` and
`BOT_RELAY_SECRET`, and set `BOT_RELAY_ENABLED=true`.

`TEAMFLOW_URL` is the address of the **API** (online, the API project's own `https://` address; locally, the port of the
`api` container). The web app's address answers 403: it does not pass the relay's calls on.

### 3. Practice, then the real thing

```bash
teamflow bot-relay --practice
```

This runs the whole path in any terminal, with a fixed answer instead of a bot. Send a test ticket, check that the
practice answer arrives, and stop it with Ctrl+C.

Then open a terminal **inside Orca** (not an agent's chat) and leave this running:

```bash
teamflow bot-relay
```

## Turning it off

Any one of these is enough:

- Press Ctrl+C in the relay's terminal.
- Set `BOT_RELAY_ENABLED=false` in `bot-relay.env`, for the next start.
- Clear `BOT_RELAY_SECRET` in TeamFlow, or set `BOT_RELAY_WORKSPACE_ID=0`, and recreate `api`. Online: `relay-off`. The relay stops at its next call, and the button disappears.

A bot that already has a ticket keeps working on it. Stop that in Orca.
