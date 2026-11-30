-- AlterTable
ALTER TABLE "claims" ADD COLUMN "ai_extracted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "ai_confidence" JSONB,
ADD COLUMN "file_hash" TEXT;

-- CreateIndex
CREATE INDEX "claims_file_hash_idx" ON "claims"("file_hash");
