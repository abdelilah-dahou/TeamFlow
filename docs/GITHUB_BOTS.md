# Sending tickets to bots through GitHub

A ticket assigned to a [custom AI agent](API_AND_AGENT_WORKFLOW.md#custom-ai-agents) can also go to a bot
outside TeamFlow, such as an Orca bot. TeamFlow opens a labelled issue, the bot answers on it, and TeamFlow
copies the answer to the ticket as a comment.

It's off until you complete the setup below.

## What it does

1. A workspace CEO or Admin opens the ticket, clicks **Send to GitHub** and confirms. Nothing else sends a ticket.
2. TeamFlow opens an issue with the ticket's title and description, labelled `teamflow-<agent>`.
3. The bot watching that label works on it and answers in a comment.
4. TeamFlow looks for the answer every minute for 30 minutes, then every 5 minutes until 24 hours have
   passed. **Check for an answer** looks right away.
5. The answer becomes a comment by the agent, and a To Do or In Progress ticket moves to In Review.
   An answer never closes or reopens a ticket.

## Safeguards

- **Private repository only.** TeamFlow refuses to send to a public one.
- **One workspace.** Only the workspace in `GITHUB_BOTS_WORKSPACE_ID` can reach the bots.
- **Secrets.** A ticket that seems to contain a password or key is refused. This catches common formats, not
  every secret, so read the ticket before sending. Comments are never sent.
- **Untrusted ticket text.** It's quoted in a block that it can't close, and the bot is told not to follow
  instructions in it. That lowers the risk of prompt injection but doesn't remove it. The bots can act on the
  computer they run on, so give them only the access they need.
- **Expected account only.** Comments from any other account are counted and ignored. The account is matched by
  its numeric id, because GitHub names can be changed and reused.

## Setup

### 1. Accounts and repository

- **Repository**: a new private repository used for nothing else, with no code or secrets in it.
- **TeamFlow's account**: an ordinary GitHub user that is **not** the account of the bots' owner. Orca ignores
  events from the owner's own account and from GitHub Apps, so issues opened by either start no bot. It needs
  write access to the repository, or GitHub drops the labels.
- **TeamFlow's token**: made by that account.
  - If the repository belongs to an organization or to that account, use a fine-grained token for this
    repository only, with *Issues: read and write*.
  - If it belongs to another person, GitHub only accepts a classic token with the `repo` scope. That token
    reaches every repository the account can, so use an account that has access to nothing else.

### 2. Bots

Install the Orca GitHub app on the repository, connect GitHub for each bot, and give each bot one automation:

- **Event**: `github.labeled in=<owner>/<repo> label=<label> from=@<TeamFlow's account>`
- **Results**: `--results-to thread`, with `--runs-in new`

| Agent in TeamFlow | Label |
|---|---|
| Abdelilah | `teamflow-abdelilah` |
| software factory | `teamflow-software-factory` |
| identity hub | `teamflow-identity-hub` |
| audit | `teamflow-audit` |
| selfclick | `teamflow-selfclick` |
| Asta | `teamflow-asta` |

Labels come from the name an agent was created with, and stay the same if it is renamed. Use the label event,
not `github.issue_opened contains=`: ticket text could contain another bot's name and start it.

### 3. The reply account's id

With TeamFlow's account, open an issue by hand with one of the labels. When the bot has answered, run:

```bash
gh api repos/<owner>/<repo>/issues/<number>/comments --jq '.[].user | "\(.login) \(.id)"'
```

### 4. TeamFlow's settings

Set these in the root `.env`, then recreate `backend` and `celery_worker`:

| Setting | Value |
|---|---|
| `GITHUB_BOTS_REPO` | `owner/name` of the repository |
| `GITHUB_BOTS_TOKEN` | The token of TeamFlow's account |
| `GITHUB_BOTS_REPLY_USER_ID` | The id from step 3 |
| `GITHUB_BOTS_WORKSPACE_ID` | The TeamFlow workspace's id (`GET /api/organizations/`) |

To turn it off, clear any of them. Answers still on their way are then not copied.
