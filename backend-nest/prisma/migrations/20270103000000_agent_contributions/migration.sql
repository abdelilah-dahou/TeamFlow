-- The work each AI agent finished, for its calendar. The app adds and reads rows; it never changes one.

-- CreateTable
CREATE TABLE "agents_contribution" (
    "id" SERIAL NOT NULL,
    "kind" VARCHAR(20) NOT NULL,
    "source_key" VARCHAR(180) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "url" VARCHAR(500) NOT NULL DEFAULT '',
    "occurred_at" TIMESTAMPTZ(6) NOT NULL,
    "organization_id" INTEGER NOT NULL,
    "agent_user_id" INTEGER NOT NULL,
    "project_id" INTEGER NOT NULL,
    "task_id" INTEGER,

    CONSTRAINT "agents_contribution_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "agents_contribution_organization_id_agent_user_id_occurred__idx" ON "agents_contribution"("organization_id", "agent_user_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "agents_contribution_organization_id_occurred_at_idx" ON "agents_contribution"("organization_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "agents_contribution_project_id_occurred_at_idx" ON "agents_contribution"("project_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "agents_contribution_agent_user_id_idx" ON "agents_contribution"("agent_user_id");

-- CreateIndex
CREATE INDEX "agents_contribution_task_id_idx" ON "agents_contribution"("task_id");

-- CreateIndex
CREATE UNIQUE INDEX "agents_contribution_organization_id_source_key_key" ON "agents_contribution"("organization_id", "source_key");

-- AddForeignKey
ALTER TABLE "agents_contribution" ADD CONSTRAINT "agents_contribution_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_contribution" ADD CONSTRAINT "agents_contribution_agent_user_id_fkey" FOREIGN KEY ("agent_user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_contribution" ADD CONSTRAINT "agents_contribution_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_contribution" ADD CONSTRAINT "agents_contribution_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Written by hand from here on.
ALTER TABLE "agents_contribution" ADD CONSTRAINT "agents_contribution_kind_check"
  CHECK ("kind" IN ('commit', 'pull_request', 'review', 'comment', 'ticket_completed', 'deployment'));
ALTER TABLE "agents_contribution" ADD CONSTRAINT "agents_contribution_source_key_check" CHECK ("source_key" <> '');

-- No policies: only the app's own role gets in.
ALTER TABLE "agents_contribution" ENABLE ROW LEVEL SECURITY;

-- Append-only. Deleting a workspace, project, agent or ticket still works: PostgreSQL does that as the owner.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'teamflow_app') THEN
    REVOKE UPDATE, DELETE, TRUNCATE ON "agents_contribution" FROM teamflow_app;
  END IF;
END $$;
