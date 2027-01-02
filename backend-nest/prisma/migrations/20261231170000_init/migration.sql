-- First migration of the NestJS-only TeamFlow, for an empty database.
-- Parts 1 and 3 are written by hand; part 2 is generated from schema.prisma.

-- 1. pgvector, in the schema Supabase uses for it. There, prisma/setup/roles.sql has already
--    created it, because the migration role may not.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
    CREATE SCHEMA IF NOT EXISTS extensions;
    CREATE EXTENSION vector WITH SCHEMA extensions;
  END IF;
END $$;

-- 2. Tables, indexes and foreign keys.

-- CreateTable
CREATE TABLE "organizations_organization" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "stripe_customer_id" VARCHAR(255),
    "stripe_subscription_id" VARCHAR(255),
    "subscription_tier" VARCHAR(20) NOT NULL DEFAULT 'starter',
    "subscription_status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts_user" (
    "id" SERIAL NOT NULL,
    "password" VARCHAR(128) NOT NULL,
    "last_login" TIMESTAMPTZ(6),
    "is_superuser" BOOLEAN NOT NULL DEFAULT false,
    "email" VARCHAR(254) NOT NULL,
    "clerk_id" VARCHAR(128),
    "first_name" VARCHAR(150) NOT NULL DEFAULT '',
    "last_name" VARCHAR(150) NOT NULL DEFAULT '',
    "name" VARCHAR(150) NOT NULL DEFAULT '',
    "role" VARCHAR(20) NOT NULL DEFAULT 'member',
    "agent_key" VARCHAR(64) NOT NULL DEFAULT '',
    "user_status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "avatar_url" VARCHAR(200) NOT NULL DEFAULT '',
    "bio" TEXT NOT NULL DEFAULT '',
    "is_staff" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "date_joined" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER,

    CONSTRAINT "accounts_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organizations_membership" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "organization_id" INTEGER NOT NULL,
    "role" VARCHAR(20) NOT NULL DEFAULT 'member',
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "invited_by_id" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_project" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'active',
    "github_repo" VARCHAR(255) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "owner_id" INTEGER,
    "organization_id" INTEGER,

    CONSTRAINT "projects_project_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "projects_project_members" (
    "id" SERIAL NOT NULL,
    "project_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "projects_project_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks_task" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'todo',
    "task_type" VARCHAR(20) NOT NULL DEFAULT 'task',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'medium',
    "due_date" DATE,
    "pr_url" VARCHAR(200) NOT NULL DEFAULT '',
    "validation_contract" JSONB NOT NULL DEFAULT '[]',
    "contract_compliance_score" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "qa_rejected" BOOLEAN NOT NULL DEFAULT false,
    "qa_rejection_reason" TEXT NOT NULL DEFAULT '',
    "order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "project_id" INTEGER NOT NULL,
    "assignee_id" INTEGER,
    "created_by_id" INTEGER,
    "organization_id" INTEGER,

    CONSTRAINT "tasks_task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks_comment" (
    "id" SERIAL NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "step_key" VARCHAR(160),
    "task_id" INTEGER NOT NULL,
    "author_id" INTEGER,

    CONSTRAINT "tasks_comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks_taskactivity" (
    "id" SERIAL NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "details" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "task_id" INTEGER NOT NULL,
    "actor_id" INTEGER,

    CONSTRAINT "tasks_taskactivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deployments_deployment" (
    "id" SERIAL NOT NULL,
    "environment" VARCHAR(20) NOT NULL DEFAULT 'staging',
    "status" VARCHAR(20) NOT NULL DEFAULT 'queued',
    "commit_sha" VARCHAR(40) NOT NULL DEFAULT '',
    "branch" VARCHAR(100) NOT NULL DEFAULT 'main',
    "logs" TEXT NOT NULL DEFAULT '',
    "duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "project_id" INTEGER NOT NULL,
    "triggered_by_id" INTEGER,
    "organization_id" INTEGER,

    CONSTRAINT "deployments_deployment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pulse_pulseplanitem" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "time_block" VARCHAR(12) NOT NULL DEFAULT 'morning',
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "task_id" INTEGER NOT NULL,

    CONSTRAINT "pulse_pulseplanitem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pulse_pulsenote" (
    "id" SERIAL NOT NULL,
    "date" DATE NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "pulse_pulsenote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pulse_pulsefocussession" (
    "id" SERIAL NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'active',
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "last_resumed_at" TIMESTAMPTZ(6),
    "elapsed_seconds" INTEGER NOT NULL DEFAULT 0,
    "ended_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER NOT NULL,
    "user_id" INTEGER NOT NULL,
    "plan_item_id" INTEGER,

    CONSTRAINT "pulse_pulsefocussession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications_notification" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "link" VARCHAR(255) NOT NULL DEFAULT '',
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recipient_id" INTEGER NOT NULL,
    "actor_id" INTEGER,
    "organization_id" INTEGER,

    CONSTRAINT "notifications_notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seo_seoaudit" (
    "id" SERIAL NOT NULL,
    "url" VARCHAR(200) NOT NULL,
    "score" INTEGER NOT NULL DEFAULT 0,
    "performance_score" INTEGER NOT NULL DEFAULT 90,
    "seo_score" INTEGER NOT NULL DEFAULT 92,
    "mobile_score" INTEGER NOT NULL DEFAULT 95,
    "load_time_ms" INTEGER NOT NULL DEFAULT 350,
    "issues" JSONB NOT NULL DEFAULT '[]',
    "metrics" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER,

    CONSTRAINT "seo_seoaudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents_codebaseembedding" (
    "id" SERIAL NOT NULL,
    "file_path" VARCHAR(500) NOT NULL,
    "chunk_index" INTEGER NOT NULL DEFAULT 0,
    "content" TEXT NOT NULL,
    "embedding" extensions.vector(384),
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER,
    "project_id" INTEGER,

    CONSTRAINT "agents_codebaseembedding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents_agentexecutiontrace" (
    "id" SERIAL NOT NULL,
    "kind" VARCHAR(20) NOT NULL DEFAULT 'graph',
    "workflow_run_id" VARCHAR(128),
    "session_id" VARCHAR(128) NOT NULL,
    "status" VARCHAR(32) NOT NULL DEFAULT 'running',
    "graph_state" JSONB NOT NULL DEFAULT '{}',
    "steps" JSONB NOT NULL DEFAULT '[]',
    "tokens_used" INTEGER NOT NULL DEFAULT 0,
    "cost_usd" DECIMAL(10,4) NOT NULL DEFAULT 0.0,
    "duration_seconds" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(6),
    "task_id" INTEGER NOT NULL,

    CONSTRAINT "agents_agentexecutiontrace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents_agentevent" (
    "id" SERIAL NOT NULL,
    "session_id" VARCHAR(128) NOT NULL,
    "event_type" VARCHAR(20) NOT NULL,
    "sender_key" VARCHAR(64) NOT NULL DEFAULT '',
    "recipient_key" VARCHAR(64) NOT NULL DEFAULT '',
    "message" TEXT NOT NULL,
    "current_work" TEXT NOT NULL DEFAULT '',
    "remaining_work" JSONB NOT NULL DEFAULT '[]',
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "step_key" VARCHAR(160),
    "organization_id" INTEGER NOT NULL,
    "project_id" INTEGER NOT NULL,
    "task_id" INTEGER NOT NULL,
    "trace_id" INTEGER,
    "sender_id" INTEGER,

    CONSTRAINT "agents_agentevent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents_customagent" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(120) NOT NULL,
    "instructions" TEXT NOT NULL,
    "can_write_code" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_id" INTEGER NOT NULL,
    "created_by_id" INTEGER,

    CONSTRAINT "agents_customagent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents_bothandoff" (
    "id" SERIAL NOT NULL,
    "key" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bot" VARCHAR(60) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'queued',
    "relay_id" VARCHAR(64) NOT NULL DEFAULT '',
    "claimed_at" TIMESTAMPTZ(6),
    "reply_ids" JSONB NOT NULL DEFAULT '[]',
    "error" VARCHAR(300) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "task_id" INTEGER NOT NULL,
    "agent_id" INTEGER NOT NULL,
    "sent_by_id" INTEGER,

    CONSTRAINT "agents_bothandoff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agents_approvalrequest" (
    "id" SERIAL NOT NULL,
    "kind" VARCHAR(32) NOT NULL DEFAULT 'release',
    "status" VARCHAR(32) NOT NULL DEFAULT 'pending',
    "branch" VARCHAR(255) NOT NULL,
    "head_sha" VARCHAR(40) NOT NULL,
    "repo" VARCHAR(255) NOT NULL DEFAULT '',
    "pr_url" VARCHAR(500) NOT NULL DEFAULT '',
    "engine" VARCHAR(32) NOT NULL DEFAULT 'graph',
    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMPTZ(6),
    "decision_reason" TEXT NOT NULL DEFAULT '',
    "result" JSONB,
    "workflow_run_id" VARCHAR(128),
    "organization_id" INTEGER NOT NULL,
    "task_id" INTEGER NOT NULL,
    "trace_id" INTEGER,
    "decided_by_id" INTEGER,

    CONSTRAINT "agents_approvalrequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrations_slackintegration" (
    "id" SERIAL NOT NULL,
    "webhook_url" TEXT NOT NULL DEFAULT '',
    "bot_token" TEXT NOT NULL DEFAULT '',
    "default_channel" VARCHAR(100) NOT NULL DEFAULT '#general',
    "devops_channel" VARCHAR(100) NOT NULL DEFAULT '#devops',
    "qa_channel" VARCHAR(100) NOT NULL DEFAULT '#qa',
    "seo_channel" VARCHAR(100) NOT NULL DEFAULT '#seo',
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_ticket_assigned" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_deployment" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_qa_rejection" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_seo_drop" BOOLEAN NOT NULL DEFAULT true,
    "notify_on_agent_response" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER NOT NULL,

    CONSTRAINT "integrations_slackintegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integrations_githubintegration" (
    "id" SERIAL NOT NULL,
    "github_token" TEXT NOT NULL DEFAULT '',
    "github_org" VARCHAR(100) NOT NULL DEFAULT '',
    "default_visibility" VARCHAR(20) NOT NULL DEFAULT 'public',
    "auto_init" BOOLEAN NOT NULL DEFAULT true,
    "include_ci_workflow" BOOLEAN NOT NULL DEFAULT true,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "account_login" VARCHAR(100) NOT NULL DEFAULT '',
    "account_name" VARCHAR(150) NOT NULL DEFAULT '',
    "account_avatar_url" VARCHAR(500) NOT NULL DEFAULT '',
    "account_type" VARCHAR(50) NOT NULL DEFAULT 'User',
    "public_repos_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "organization_id" INTEGER NOT NULL,

    CONSTRAINT "integrations_githubintegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "queues_deadlettermessage" (
    "id" SERIAL NOT NULL,
    "task_id" VARCHAR(255) NOT NULL,
    "task_name" VARCHAR(255) NOT NULL,
    "queue_name" VARCHAR(100) NOT NULL DEFAULT 'agent-runs',
    "payload" JSONB NOT NULL DEFAULT '{}',
    "args" JSONB NOT NULL DEFAULT '[]',
    "kwargs" JSONB NOT NULL DEFAULT '{}',
    "exception_class" VARCHAR(255) NOT NULL DEFAULT '',
    "exception_message" TEXT NOT NULL DEFAULT '',
    "traceback" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "last_replayed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "trace_id" INTEGER,

    CONSTRAINT "queues_deadlettermessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_refresh_session" (
    "id" SERIAL NOT NULL,
    "jti" VARCHAR(64) NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "rotated_at" TIMESTAMPTZ(6),
    "user_id" INTEGER NOT NULL,

    CONSTRAINT "auth_refresh_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_limit_bucket" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(160) NOT NULL,
    "hits" INTEGER NOT NULL DEFAULT 0,
    "resets_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "rate_limit_bucket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounts_user_email_key" ON "accounts_user"("email");

-- CreateIndex
CREATE UNIQUE INDEX "accounts_user_clerk_id_key" ON "accounts_user"("clerk_id");

-- CreateIndex
CREATE INDEX "accounts_user_agent_key_idx" ON "accounts_user"("agent_key");

-- CreateIndex
CREATE INDEX "accounts_user_organization_id_idx" ON "accounts_user"("organization_id");

-- CreateIndex
CREATE INDEX "membership_org_status_idx" ON "organizations_membership"("organization_id", "status");

-- CreateIndex
CREATE INDEX "organizations_membership_invited_by_id_idx" ON "organizations_membership"("invited_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "unique_membership_per_workspace" ON "organizations_membership"("user_id", "organization_id");

-- CreateIndex
CREATE INDEX "proj_org_stat_idx" ON "projects_project"("organization_id", "status");

-- CreateIndex
CREATE INDEX "projects_project_owner_id_idx" ON "projects_project"("owner_id");

-- CreateIndex
CREATE INDEX "projects_project_members_user_id_idx" ON "projects_project_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "projects_project_members_project_id_user_id_key" ON "projects_project_members"("project_id", "user_id");

-- CreateIndex
CREATE INDEX "task_proj_stat_ord_idx" ON "tasks_task"("project_id", "status", "order");

-- CreateIndex
CREATE INDEX "task_org_stat_idx" ON "tasks_task"("organization_id", "status");

-- CreateIndex
CREATE INDEX "task_assignee_stat_idx" ON "tasks_task"("assignee_id", "status");

-- CreateIndex
CREATE INDEX "tasks_task_created_by_id_idx" ON "tasks_task"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "tasks_comment_step_key_key" ON "tasks_comment"("step_key");

-- CreateIndex
CREATE INDEX "comment_task_created_idx" ON "tasks_comment"("task_id", "created_at");

-- CreateIndex
CREATE INDEX "tasks_comment_author_id_idx" ON "tasks_comment"("author_id");

-- CreateIndex
CREATE INDEX "act_task_created_idx" ON "tasks_taskactivity"("task_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "tasks_taskactivity_actor_id_idx" ON "tasks_taskactivity"("actor_id");

-- CreateIndex
CREATE INDEX "deployments_deployment_organization_id_idx" ON "deployments_deployment"("organization_id");

-- CreateIndex
CREATE INDEX "deployments_deployment_project_id_idx" ON "deployments_deployment"("project_id");

-- CreateIndex
CREATE INDEX "deployments_deployment_triggered_by_id_idx" ON "deployments_deployment"("triggered_by_id");

-- CreateIndex
CREATE INDEX "pulse_pulseplanitem_organization_id_user_id_date_idx" ON "pulse_pulseplanitem"("organization_id", "user_id", "date");

-- CreateIndex
CREATE INDEX "pulse_pulseplanitem_task_id_idx" ON "pulse_pulseplanitem"("task_id");

-- CreateIndex
CREATE UNIQUE INDEX "pulse_pulseplanitem_user_id_date_task_id_key" ON "pulse_pulseplanitem"("user_id", "date", "task_id");

-- CreateIndex
CREATE INDEX "pulse_pulsenote_organization_id_user_id_date_idx" ON "pulse_pulsenote"("organization_id", "user_id", "date");

-- CreateIndex
CREATE UNIQUE INDEX "pulse_pulsenote_user_id_date_key" ON "pulse_pulsenote"("user_id", "date");

-- CreateIndex
CREATE INDEX "pulse_pulsefocussession_organization_id_user_id_status_idx" ON "pulse_pulsefocussession"("organization_id", "user_id", "status");

-- CreateIndex
CREATE INDEX "pulse_pulsefocussession_organization_id_user_id_started_at_idx" ON "pulse_pulsefocussession"("organization_id", "user_id", "started_at");

-- CreateIndex
CREATE INDEX "pulse_pulsefocussession_user_id_idx" ON "pulse_pulsefocussession"("user_id");

-- CreateIndex
CREATE INDEX "pulse_pulsefocussession_plan_item_id_idx" ON "pulse_pulsefocussession"("plan_item_id");

-- CreateIndex
CREATE INDEX "notifications_notification_recipient_id_created_at_idx" ON "notifications_notification"("recipient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notifications_notification_organization_id_idx" ON "notifications_notification"("organization_id");

-- CreateIndex
CREATE INDEX "notifications_notification_actor_id_idx" ON "notifications_notification"("actor_id");

-- CreateIndex
CREATE INDEX "seo_seoaudit_organization_id_idx" ON "seo_seoaudit"("organization_id");

-- CreateIndex
CREATE INDEX "agents_codebaseembedding_file_path_idx" ON "agents_codebaseembedding"("file_path");

-- CreateIndex
CREATE INDEX "agents_codebaseembedding_project_id_idx" ON "agents_codebaseembedding"("project_id");

-- CreateIndex
CREATE INDEX "agents_codebaseembedding_organization_id_idx" ON "agents_codebaseembedding"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "agents_agentexecutiontrace_workflow_run_id_key" ON "agents_agentexecutiontrace"("workflow_run_id");

-- CreateIndex
CREATE INDEX "agents_agentexecutiontrace_session_id_idx" ON "agents_agentexecutiontrace"("session_id");

-- CreateIndex
CREATE INDEX "agents_agentexecutiontrace_task_id_created_at_idx" ON "agents_agentexecutiontrace"("task_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "agents_agentexecutiontrace_status_created_at_idx" ON "agents_agentexecutiontrace"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "agents_agentevent_step_key_key" ON "agents_agentevent"("step_key");

-- CreateIndex
CREATE INDEX "agents_agentevent_organization_id_project_id_id_idx" ON "agents_agentevent"("organization_id", "project_id", "id");

-- CreateIndex
CREATE INDEX "agents_agentevent_task_id_session_id_id_idx" ON "agents_agentevent"("task_id", "session_id", "id");

-- CreateIndex
CREATE INDEX "agents_agentevent_project_id_idx" ON "agents_agentevent"("project_id");

-- CreateIndex
CREATE INDEX "agents_agentevent_trace_id_idx" ON "agents_agentevent"("trace_id");

-- CreateIndex
CREATE INDEX "agents_agentevent_sender_id_idx" ON "agents_agentevent"("sender_id");

-- CreateIndex
CREATE INDEX "agents_agentevent_session_id_idx" ON "agents_agentevent"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "agents_customagent_user_id_key" ON "agents_customagent"("user_id");

-- CreateIndex
CREATE INDEX "agents_customagent_created_by_id_idx" ON "agents_customagent"("created_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "agents_bothandoff_key_key" ON "agents_bothandoff"("key");

-- CreateIndex
CREATE INDEX "agents_bothandoff_task_id_idx" ON "agents_bothandoff"("task_id");

-- CreateIndex
CREATE INDEX "agents_bothandoff_agent_id_idx" ON "agents_bothandoff"("agent_id");

-- CreateIndex
CREATE INDEX "agents_bothandoff_sent_by_id_idx" ON "agents_bothandoff"("sent_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "agents_approvalrequest_workflow_run_id_key" ON "agents_approvalrequest"("workflow_run_id");

-- CreateIndex
CREATE INDEX "agents_appr_org_task_stat_idx" ON "agents_approvalrequest"("organization_id", "task_id", "status");

-- CreateIndex
CREATE INDEX "agents_approvalrequest_task_id_idx" ON "agents_approvalrequest"("task_id");

-- CreateIndex
CREATE INDEX "agents_approvalrequest_trace_id_idx" ON "agents_approvalrequest"("trace_id");

-- CreateIndex
CREATE INDEX "agents_approvalrequest_decided_by_id_idx" ON "agents_approvalrequest"("decided_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "integrations_slackintegration_organization_id_key" ON "integrations_slackintegration"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "integrations_githubintegration_organization_id_key" ON "integrations_githubintegration"("organization_id");

-- CreateIndex
CREATE INDEX "dlq_status_created_idx" ON "queues_deadlettermessage"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "dlq_queue_status_idx" ON "queues_deadlettermessage"("queue_name", "status");

-- CreateIndex
CREATE INDEX "queues_deadlettermessage_created_at_idx" ON "queues_deadlettermessage"("created_at");

-- CreateIndex
CREATE INDEX "queues_deadlettermessage_task_id_idx" ON "queues_deadlettermessage"("task_id");

-- CreateIndex
CREATE INDEX "queues_deadlettermessage_trace_id_idx" ON "queues_deadlettermessage"("trace_id");

-- CreateIndex
CREATE UNIQUE INDEX "auth_refresh_session_jti_key" ON "auth_refresh_session"("jti");

-- CreateIndex
CREATE INDEX "auth_refresh_session_user_id_idx" ON "auth_refresh_session"("user_id");

-- CreateIndex
CREATE INDEX "auth_refresh_session_expires_at_idx" ON "auth_refresh_session"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_bucket_key_key" ON "rate_limit_bucket"("key");

-- CreateIndex
CREATE INDEX "rate_limit_bucket_resets_at_idx" ON "rate_limit_bucket"("resets_at");

-- AddForeignKey
ALTER TABLE "accounts_user" ADD CONSTRAINT "accounts_user_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizations_membership" ADD CONSTRAINT "organizations_membership_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizations_membership" ADD CONSTRAINT "organizations_membership_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizations_membership" ADD CONSTRAINT "organizations_membership_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project" ADD CONSTRAINT "projects_project_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project" ADD CONSTRAINT "projects_project_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_members" ADD CONSTRAINT "projects_project_members_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "projects_project_members" ADD CONSTRAINT "projects_project_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_task" ADD CONSTRAINT "tasks_task_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_task" ADD CONSTRAINT "tasks_task_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_task" ADD CONSTRAINT "tasks_task_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_task" ADD CONSTRAINT "tasks_task_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_comment" ADD CONSTRAINT "tasks_comment_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_comment" ADD CONSTRAINT "tasks_comment_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_taskactivity" ADD CONSTRAINT "tasks_taskactivity_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks_taskactivity" ADD CONSTRAINT "tasks_taskactivity_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments_deployment" ADD CONSTRAINT "deployments_deployment_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments_deployment" ADD CONSTRAINT "deployments_deployment_triggered_by_id_fkey" FOREIGN KEY ("triggered_by_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deployments_deployment" ADD CONSTRAINT "deployments_deployment_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulseplanitem" ADD CONSTRAINT "pulse_pulseplanitem_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulseplanitem" ADD CONSTRAINT "pulse_pulseplanitem_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulseplanitem" ADD CONSTRAINT "pulse_pulseplanitem_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulsenote" ADD CONSTRAINT "pulse_pulsenote_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulsenote" ADD CONSTRAINT "pulse_pulsenote_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulsefocussession" ADD CONSTRAINT "pulse_pulsefocussession_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulsefocussession" ADD CONSTRAINT "pulse_pulsefocussession_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pulse_pulsefocussession" ADD CONSTRAINT "pulse_pulsefocussession_plan_item_id_fkey" FOREIGN KEY ("plan_item_id") REFERENCES "pulse_pulseplanitem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications_notification" ADD CONSTRAINT "notifications_notification_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications_notification" ADD CONSTRAINT "notifications_notification_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications_notification" ADD CONSTRAINT "notifications_notification_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seo_seoaudit" ADD CONSTRAINT "seo_seoaudit_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_codebaseembedding" ADD CONSTRAINT "agents_codebaseembedding_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_codebaseembedding" ADD CONSTRAINT "agents_codebaseembedding_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_agentexecutiontrace" ADD CONSTRAINT "agents_agentexecutiontrace_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_agentevent" ADD CONSTRAINT "agents_agentevent_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_agentevent" ADD CONSTRAINT "agents_agentevent_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects_project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_agentevent" ADD CONSTRAINT "agents_agentevent_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_agentevent" ADD CONSTRAINT "agents_agentevent_trace_id_fkey" FOREIGN KEY ("trace_id") REFERENCES "agents_agentexecutiontrace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_agentevent" ADD CONSTRAINT "agents_agentevent_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_customagent" ADD CONSTRAINT "agents_customagent_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_customagent" ADD CONSTRAINT "agents_customagent_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_bothandoff" ADD CONSTRAINT "agents_bothandoff_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_bothandoff" ADD CONSTRAINT "agents_bothandoff_agent_id_fkey" FOREIGN KEY ("agent_id") REFERENCES "agents_customagent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_bothandoff" ADD CONSTRAINT "agents_bothandoff_sent_by_id_fkey" FOREIGN KEY ("sent_by_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_approvalrequest" ADD CONSTRAINT "agents_approvalrequest_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_approvalrequest" ADD CONSTRAINT "agents_approvalrequest_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks_task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_approvalrequest" ADD CONSTRAINT "agents_approvalrequest_trace_id_fkey" FOREIGN KEY ("trace_id") REFERENCES "agents_agentexecutiontrace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "agents_approvalrequest" ADD CONSTRAINT "agents_approvalrequest_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrations_slackintegration" ADD CONSTRAINT "integrations_slackintegration_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integrations_githubintegration" ADD CONSTRAINT "integrations_githubintegration_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations_organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "queues_deadlettermessage" ADD CONSTRAINT "queues_deadlettermessage_trace_id_fkey" FOREIGN KEY ("trace_id") REFERENCES "agents_agentexecutiontrace"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_refresh_session" ADD CONSTRAINT "auth_refresh_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "accounts_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- 3. What Prisma cannot express.

-- One seat per agent and workspace.
CREATE UNIQUE INDEX "unique_agent_seat_per_organization" ON "accounts_user" ("organization_id", "agent_key") WHERE "agent_key" <> '';
-- One open handoff to a bot per ticket.
CREATE UNIQUE INDEX "one_active_bot_handoff" ON "agents_bothandoff" ("task_id") WHERE "status" IN ('queued', 'delivering', 'waiting');
-- One running run per ticket. Answers to comments ("prompt") may run next to it.
CREATE UNIQUE INDEX "one_active_run_per_ticket" ON "agents_agentexecutiontrace" ("task_id") WHERE "status" = 'running' AND "kind" <> 'prompt';
-- One release waiting for a decision per ticket.
CREATE UNIQUE INDEX "one_pending_approval_per_ticket" ON "agents_approvalrequest" ("task_id") WHERE "status" = 'pending';

-- Allowed values, which Django only checked in Python.
ALTER TABLE "organizations_organization"
  ADD CONSTRAINT "organizations_organization_subscription_tier_check" CHECK ("subscription_tier" IN ('starter', 'growth', 'enterprise')),
  ADD CONSTRAINT "organizations_organization_subscription_status_check" CHECK ("subscription_status" IN ('active', 'past_due', 'canceled', 'incomplete'));
ALTER TABLE "accounts_user"
  ADD CONSTRAINT "accounts_user_role_check" CHECK ("role" IN ('ceo', 'pm', 'tech_lead', 'backend', 'frontend', 'devops', 'qa', 'designer', 'seo', 'admin', 'member')),
  ADD CONSTRAINT "accounts_user_user_status_check" CHECK ("user_status" IN ('active', 'offline', 'pending', 'disabled'));
ALTER TABLE "organizations_membership"
  ADD CONSTRAINT "organizations_membership_role_check" CHECK ("role" IN ('ceo', 'admin', 'member')),
  ADD CONSTRAINT "organizations_membership_status_check" CHECK ("status" IN ('active', 'invited'));
ALTER TABLE "projects_project"
  ADD CONSTRAINT "projects_project_status_check" CHECK ("status" IN ('active', 'on_hold', 'completed', 'archived'));
ALTER TABLE "tasks_task"
  ADD CONSTRAINT "tasks_task_status_check" CHECK ("status" IN ('todo', 'in_progress', 'in_review', 'qa', 'done')),
  ADD CONSTRAINT "tasks_task_task_type_check" CHECK ("task_type" IN ('feature', 'bug', 'task')),
  ADD CONSTRAINT "tasks_task_priority_check" CHECK ("priority" IN ('low', 'medium', 'high', 'urgent')),
  ADD CONSTRAINT "tasks_task_order_check" CHECK ("order" >= 0);
ALTER TABLE "deployments_deployment"
  ADD CONSTRAINT "deployments_deployment_environment_check" CHECK ("environment" IN ('dev', 'staging', 'production')),
  ADD CONSTRAINT "deployments_deployment_status_check" CHECK ("status" IN ('queued', 'in_progress', 'success', 'failed', 'rolled_back', 'cancelled')),
  ADD CONSTRAINT "deployments_deployment_duration_seconds_check" CHECK ("duration_seconds" >= 0);
ALTER TABLE "pulse_pulseplanitem"
  ADD CONSTRAINT "pulse_pulseplanitem_time_block_check" CHECK ("time_block" IN ('morning', 'afternoon', 'evening')),
  ADD CONSTRAINT "pulse_pulseplanitem_position_check" CHECK ("position" >= 0);
ALTER TABLE "pulse_pulsefocussession"
  ADD CONSTRAINT "pulse_pulsefocussession_status_check" CHECK ("status" IN ('active', 'paused', 'completed')),
  ADD CONSTRAINT "pulse_pulsefocussession_elapsed_seconds_check" CHECK ("elapsed_seconds" >= 0);
ALTER TABLE "seo_seoaudit"
  ADD CONSTRAINT "seo_seoaudit_score_check" CHECK ("score" >= 0),
  ADD CONSTRAINT "seo_seoaudit_performance_score_check" CHECK ("performance_score" >= 0),
  ADD CONSTRAINT "seo_seoaudit_seo_score_check" CHECK ("seo_score" >= 0),
  ADD CONSTRAINT "seo_seoaudit_mobile_score_check" CHECK ("mobile_score" >= 0),
  ADD CONSTRAINT "seo_seoaudit_load_time_ms_check" CHECK ("load_time_ms" >= 0);
ALTER TABLE "agents_codebaseembedding"
  ADD CONSTRAINT "agents_codebaseembedding_chunk_index_check" CHECK ("chunk_index" >= 0);
ALTER TABLE "agents_agentexecutiontrace"
  ADD CONSTRAINT "agents_agentexecutiontrace_kind_check" CHECK ("kind" IN ('graph', 'chain', 'custom', 'prompt', 'release')),
  ADD CONSTRAINT "agents_agentexecutiontrace_status_check" CHECK ("status" IN ('running', 'awaiting_approval', 'completed', 'failed')),
  ADD CONSTRAINT "agents_agentexecutiontrace_tokens_used_check" CHECK ("tokens_used" >= 0),
  ADD CONSTRAINT "agents_agentexecutiontrace_cost_usd_check" CHECK ("cost_usd" >= 0);
ALTER TABLE "agents_agentevent"
  ADD CONSTRAINT "agents_agentevent_event_type_check" CHECK ("event_type" IN ('queued', 'started', 'progress', 'thought', 'handoff', 'blocked', 'completed', 'failed'));
ALTER TABLE "agents_bothandoff"
  ADD CONSTRAINT "agents_bothandoff_status_check" CHECK ("status" IN ('queued', 'delivering', 'waiting', 'answered', 'failed', 'expired'));
ALTER TABLE "agents_approvalrequest"
  ADD CONSTRAINT "agents_approvalrequest_kind_check" CHECK ("kind" IN ('release')),
  ADD CONSTRAINT "agents_approvalrequest_status_check" CHECK ("status" IN ('pending', 'approved', 'rejected', 'superseded', 'executed', 'failed')),
  ADD CONSTRAINT "agents_approvalrequest_engine_check" CHECK ("engine" IN ('graph', 'chain'));
ALTER TABLE "integrations_githubintegration"
  ADD CONSTRAINT "integrations_githubintegration_default_visibility_check" CHECK ("default_visibility" IN ('public', 'private'));
ALTER TABLE "queues_deadlettermessage"
  ADD CONSTRAINT "queues_deadlettermessage_status_check" CHECK ("status" IN ('pending', 'replayed', 'purged', 'resolved')),
  ADD CONSTRAINT "queues_deadlettermessage_retry_count_check" CHECK ("retry_count" >= 0);
ALTER TABLE "rate_limit_bucket"
  ADD CONSTRAINT "rate_limit_bucket_hits_check" CHECK ("hits" >= 0);

-- Row security on every table and no policy: Supabase's public API roles see nothing even if
-- someone grants them rights by mistake. The app role bypasses it (prisma/setup/roles.sql).
ALTER TABLE "accounts_user" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents_agentevent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents_agentexecutiontrace" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents_approvalrequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents_bothandoff" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents_codebaseembedding" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "agents_customagent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "auth_refresh_session" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "deployments_deployment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integrations_githubintegration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "integrations_slackintegration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "notifications_notification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organizations_membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organizations_organization" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "projects_project" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "projects_project_members" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pulse_pulsefocussession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pulse_pulsenote" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pulse_pulseplanitem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "queues_deadlettermessage" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "rate_limit_bucket" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "seo_seoaudit" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tasks_comment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tasks_task" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "tasks_taskactivity" ENABLE ROW LEVEL SECURITY;
-- Prisma's own table. The app has no use for it.
ALTER TABLE IF EXISTS "_prisma_migrations" ENABLE ROW LEVEL SECURITY;
DO $$
BEGIN
  IF to_regclass('"_prisma_migrations"') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'teamflow_app') THEN
    REVOKE ALL ON "_prisma_migrations" FROM teamflow_app;
  END IF;
END $$;
