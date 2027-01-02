# The TeamFlow database

`schema.prisma` and `migrations/` are the only owners of the schema. Django has no say in it.

## Set up an empty database

1. `npm run db:setup` once, as `postgres`. It creates the roles `teamflow_owner` (migrations) and `teamflow_app` (the app) and closes the schema to Supabase's public API roles. SQL: `setup/roles.sql`.
2. `npm run db:migrate` with `DIRECT_URL`, as `teamflow_owner`. Safe to repeat.
3. `npm run db:check-access`. Fails if a table is open.

The app only gets `DATABASE_URL`, as `teamflow_app`. Online it also needs `DATABASE_CA_CERT`, and refuses to start without it.

## Change the schema

1. Edit `schema.prisma`.
2. `npx prisma migrate dev --create-only --name <change>` on a local database. Never run `migrate dev`, `migrate reset` or `db push` online: the last two can erase data.
3. For a new table, add by hand: `ALTER TABLE "<table>" ENABLE ROW LEVEL SECURITY;` and check constraints for its statuses. `db:check-access` fails if you forget the first.
4. Run `npm run test:schema-rules` on a throwaway database.

An applied migration is never edited.

## Written by hand in the first migration

| Rule | Why |
|---|---|
| `unique_agent_seat_per_organization` | One seat per agent and workspace |
| `one_active_bot_handoff` | One open handoff per ticket |
| `one_active_run_per_ticket` | One running run per ticket; answers to comments may run next to it |
| `one_pending_approval_per_ticket` | One release waiting for a decision |
| `*_check` constraints | Allowed statuses, roles and kinds |
| Row security, no policies | Second lock behind the missing rights |

## Written by hand later

| Rule | Why |
|---|---|
| `agents_contribution`: no `UPDATE`, `DELETE` or `TRUNCATE` for `teamflow_app` | The app only adds and reads the work of agents. `db:check-access` fails if it could change it |
