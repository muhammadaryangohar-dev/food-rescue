-- Prevention edge cases (2026-12-20): sold-out demand, estimated forecasts, extra batches
-- cooked on the day, known bookings, Ramadan as a built-in kind of day. Only adds; no data removed.

-- AlterEnum
ALTER TYPE "ExceptionKind" ADD VALUE 'RAMADAN';

-- AlterTable
ALTER TABLE "daily_food_records" ADD COLUMN     "forecast_estimated" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "missed_demand" INTEGER;

-- CreateTable
CREATE TABLE "extra_batches" (
    "id" SERIAL NOT NULL,
    "record_id" INTEGER NOT NULL,
    "servings" INTEGER NOT NULL,
    "reason_code" TEXT NOT NULL,
    "note" TEXT,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "extra_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" SERIAL NOT NULL,
    "organisation_id" INTEGER NOT NULL,
    "date" DATE NOT NULL,
    "guests" INTEGER NOT NULL,
    "label" TEXT NOT NULL,
    "items" JSONB,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "extra_batches_record_id_idx" ON "extra_batches"("record_id");

-- CreateIndex
CREATE INDEX "bookings_organisation_id_date_idx" ON "bookings"("organisation_id", "date");

-- AddForeignKey
ALTER TABLE "extra_batches" ADD CONSTRAINT "extra_batches_record_id_fkey" FOREIGN KEY ("record_id") REFERENCES "daily_food_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================ CHECK constraints (hand-written)

-- Customers turned away only make sense on a sold-out day, and are never negative
ALTER TABLE "daily_food_records" ADD CONSTRAINT "chk_record_missed_demand" CHECK ("missed_demand" IS NULL OR ("missed_demand" >= 0 AND "sold_out"));
-- An extra batch adds food
ALTER TABLE "extra_batches" ADD CONSTRAINT "chk_extra_batch_servings" CHECK ("servings" > 0 AND "servings" <= 100000);
-- A booking has guests
ALTER TABLE "bookings" ADD CONSTRAINT "chk_booking_guests" CHECK ("guests" > 0 AND "guests" <= 5000);
