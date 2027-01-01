# Sending tickets to the Orca bots on your computer

A ticket assigned to a [custom AI agent](API_AND_AGENT_WORKFLOW.md#custom-ai-agents) can also go to the Orca bot
of the same name. A small relay on the bots' computer fetches the ticket, asks the bot, and brings its answer
back as a comment.

It's off until you complete the setup below, in TeamFlow and on the computer.

## What it does

1. A workspace CEO or Admin opens the ticket, clicks **Send to the bot** and confirms. Nothing else sends a ticket.
2. The relay asks TeamFlow for work every 15 seconds. It puts the ticket to the bot as a question, in a new chat.
3. The bot replies. The relay posts each reply (five at most) as a comment by the agent, and a To Do or
   In Progress ticket moves to In Review. An answer never closes or reopens a ticket.

If the relay doesn't fetch the ticket within an hour, it's dropped and the ticket says so. An answer is
expected within 24 hours and accepted for 7 days.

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
- **Fixed list of bots**, in TeamFlow (`backend-nest/src/bot-relay/send-to-bot.ts`) and again in the relay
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

## Setup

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

The workspace needs agents created with these names. Renaming one later changes nothing.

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
- Clear `BOT_RELAY_SECRET` in TeamFlow and recreate `api`. The relay stops at its next call, and the button disappears.

A bot that already has a ticket keeps working on it. Stop that in Orca.
