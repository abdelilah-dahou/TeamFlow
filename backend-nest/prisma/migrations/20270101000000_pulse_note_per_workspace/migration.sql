-- A person has one note a day in each of their workspaces.

-- DropIndex
DROP INDEX "pulse_pulsenote_organization_id_user_id_date_idx";

-- DropIndex
DROP INDEX "pulse_pulsenote_user_id_date_key";

-- CreateIndex
CREATE UNIQUE INDEX "pulse_pulsenote_organization_id_user_id_date_key" ON "pulse_pulsenote"("organization_id", "user_id", "date");
