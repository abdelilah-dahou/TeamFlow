-- Who may use the AI keys of the platform, who founded a workspace, and one-time invitation links.

-- AlterTable
ALTER TABLE "organizations_organization" ADD COLUMN     "ai_allowed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "founder_id" INTEGER;

-- AlterTable
ALTER TABLE "organizations_membership" ADD COLUMN     "invitation_expires_at" TIMESTAMPTZ(6),
ADD COLUMN     "invitation_hash" VARCHAR(64);

-- CreateIndex
CREATE INDEX "organizations_organization_founder_id_idx" ON "organizations_organization"("founder_id");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_membership_invitation_hash_key" ON "organizations_membership"("invitation_hash");

-- AddForeignKey
ALTER TABLE "organizations_organization" ADD CONSTRAINT "organizations_organization_founder_id_fkey" FOREIGN KEY ("founder_id") REFERENCES "accounts_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
