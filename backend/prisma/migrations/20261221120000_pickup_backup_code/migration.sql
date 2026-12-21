-- Backup pickup code (2026-12-21). Normally the collector presses "I have arrived", sees the
-- pickup code and the restaurant / marquee enters it. When the collector's screen does not work,
-- the restaurant makes a backup code, reads it out, and only the collector may enter it.
-- Only additions: three empty columns, no existing data changes.
ALTER TABLE "rescue_tasks" ADD COLUMN "pickup_backup_nonce" TEXT;
ALTER TABLE "rescue_tasks" ADD COLUMN "pickup_backup_otp_hash" TEXT;
ALTER TABLE "rescue_tasks" ADD COLUMN "pickup_backup_expires_at" TIMESTAMP(3);

-- A backup code always has its hash and its expiry together
ALTER TABLE "rescue_tasks" ADD CONSTRAINT "chk_task_backup_code" CHECK (
  ("pickup_backup_otp_hash" IS NULL) = ("pickup_backup_expires_at" IS NULL)
);
