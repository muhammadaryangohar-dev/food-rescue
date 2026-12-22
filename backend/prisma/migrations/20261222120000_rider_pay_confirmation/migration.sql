-- Rider confirms or disputes a payment (testing issue 5, 2026-12-22). After the NGO marks a
-- ride paid, the rider answers "I got paid" (CONFIRMED) or "Not paid" (DISPUTED, with a
-- reason). No answer within 7 days counts as confirmed; that is worked out when read.
-- Only additions: three empty columns, no existing data changes.
ALTER TABLE "rescue_tasks" ADD COLUMN "fare_pay_answer" TEXT;
ALTER TABLE "rescue_tasks" ADD COLUMN "fare_pay_answered_at" TIMESTAMP(3);
ALTER TABLE "rescue_tasks" ADD COLUMN "fare_pay_dispute_reason" TEXT;

-- Only these two answers, only after the NGO marked the ride paid, and a dispute needs a reason
ALTER TABLE "rescue_tasks" ADD CONSTRAINT "chk_task_fare_pay_answer" CHECK (
  ("fare_pay_answer" IS NULL OR "fare_pay_answer" IN ('CONFIRMED', 'DISPUTED'))
  AND ("fare_pay_answer" IS NULL OR "fare_paid_at" IS NOT NULL)
  AND ("fare_pay_answer" IS NULL OR "fare_pay_answered_at" IS NOT NULL)
  AND ("fare_pay_answer" IS DISTINCT FROM 'DISPUTED' OR length(trim(coalesce("fare_pay_dispute_reason", ''))) > 0)
);
