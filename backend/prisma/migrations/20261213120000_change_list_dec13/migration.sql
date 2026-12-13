-- Change list of 2026-12-13 (FoodRescue_Change_List_Updated.pdf):
-- certificate upload and scan, owner details, admin-first rider check then up to 3 NGOs,
-- several vehicles (pickup added), "I have arrived" handover codes, both-sides quantities,
-- rider cancellations, real road distances, rider fares, event types and event food
-- categories, demand exception days.

-- CreateEnum
CREATE TYPE "DocumentKind" AS ENUM ('FOOD_CERTIFICATE', 'OWNER_CNIC', 'RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE', 'VEHICLE_DOCUMENT');

-- CreateEnum
CREATE TYPE "CategoryScope" AS ENUM ('ALL', 'RESTAURANT', 'EVENT');

-- CreateEnum
CREATE TYPE "EventType" AS ENUM ('MEHNDI', 'BARAAT', 'WALIMA', 'NIKAH', 'ENGAGEMENT', 'BIRTHDAY', 'AQIQA', 'CORPORATE', 'CONFERENCE', 'EDUCATIONAL', 'GOVERNMENT', 'RELIGIOUS', 'CHARITY', 'OTHER');

-- CreateEnum
CREATE TYPE "ExceptionKind" AS ENUM ('SPECIAL_DAY', 'GOOD_WEATHER', 'BAD_WEATHER', 'LOCAL_EVENT', 'OTHER');

-- AlterEnum
ALTER TYPE "VehicleType" ADD VALUE 'PICKUP';

-- AlterTable
ALTER TABLE "events" ADD COLUMN     "event_type" "EventType";

-- AlterTable
ALTER TABLE "food_categories" ADD COLUMN     "match_group" TEXT,
ADD COLUMN     "scope" "CategoryScope" NOT NULL DEFAULT 'ALL';

-- AlterTable
ALTER TABLE "handover_records" ADD COLUMN     "flagged_at" TIMESTAMP(3),
ADD COLUMN     "giver_quantity" INTEGER,
ADD COLUMN     "giver_reason" TEXT,
ADD COLUMN     "receiver_quantity" INTEGER,
ADD COLUMN     "receiver_reason" TEXT;

-- AlterTable
ALTER TABLE "organisations" ADD COLUMN     "block_reason" TEXT,
ADD COLUMN     "blocked_at" TIMESTAMP(3),
ADD COLUMN     "city" TEXT,
ADD COLUMN     "location_source" TEXT,
ADD COLUMN     "owner_cnic_hash" TEXT,
ADD COLUMN     "owner_cnic_last4" TEXT,
ADD COLUMN     "owner_name" TEXT,
ADD COLUMN     "rejection_code" TEXT,
ADD COLUMN     "rejection_note" TEXT;

-- AlterTable
ALTER TABLE "rescue_tasks" ADD COLUMN     "arrived_at_dropoff_at" TIMESTAMP(3),
ADD COLUMN     "arrived_at_pickup_at" TIMESTAMP(3),
ADD COLUMN     "claimed_at" TIMESTAMP(3),
ADD COLUMN     "delivery_code_expires_at" TIMESTAMP(3),
ADD COLUMN     "delivery_nonce" TEXT,
ADD COLUMN     "fare_paid_at" TIMESTAMP(3),
ADD COLUMN     "fare_rs" INTEGER,
ADD COLUMN     "pickup_code_expires_at" TIMESTAMP(3),
ADD COLUMN     "pickup_nonce" TEXT,
ADD COLUMN     "ride_distance_km" DOUBLE PRECISION,
ADD COLUMN     "trip_key" TEXT,
ADD COLUMN     "trip_km" DOUBLE PRECISION,
ALTER COLUMN "pickup_otp_hash" DROP NOT NULL,
ALTER COLUMN "delivery_otp_hash" DROP NOT NULL;

-- AlterTable
ALTER TABLE "rider_memberships" ADD COLUMN     "reason_code" TEXT,
ADD COLUMN     "terms_accepted_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "volunteer_profiles" ADD COLUMN     "admin_check_status" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "admin_checked_at" TIMESTAMP(3),
ADD COLUMN     "admin_rejection_code" TEXT,
ADD COLUMN     "admin_rejection_note" TEXT,
ADD COLUMN     "driving_licence_number" TEXT,
ADD COLUMN     "live_latitude" DOUBLE PRECISION,
ADD COLUMN     "live_location_at" TIMESTAMP(3),
ADD COLUMN     "live_longitude" DOUBLE PRECISION,
ADD COLUMN     "admin_reminder_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "rider_vehicles" (
    "id" SERIAL NOT NULL,
    "volunteer_id" INTEGER NOT NULL,
    "type" "VehicleType" NOT NULL,
    "registration_number" TEXT,
    "max_servings" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rider_vehicles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" SERIAL NOT NULL,
    "kind" "DocumentKind" NOT NULL,
    "organisation_id" INTEGER,
    "volunteer_id" INTEGER,
    "vehicle_id" INTEGER,
    "file_name" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "data" BYTEA NOT NULL,
    "ocr_status" TEXT,
    "ocr_text" TEXT,
    "ocr_fields" JSONB,
    "uploaded_by_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rider_cancellations" (
    "id" SERIAL NOT NULL,
    "volunteer_id" INTEGER NOT NULL,
    "task_id" INTEGER NOT NULL,
    "ngo_id" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "late" BOOLEAN NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rider_cancellations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demand_exceptions" (
    "id" SERIAL NOT NULL,
    "organisation_id" INTEGER,
    "date" DATE NOT NULL,
    "kind" "ExceptionKind" NOT NULL,
    "label" TEXT NOT NULL,
    "uplift_percent" DOUBLE PRECISION,
    "created_by_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "demand_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "route_cache" (
    "id" SERIAL NOT NULL,
    "from_lat" DOUBLE PRECISION NOT NULL,
    "from_lng" DOUBLE PRECISION NOT NULL,
    "to_lat" DOUBLE PRECISION NOT NULL,
    "to_lng" DOUBLE PRECISION NOT NULL,
    "distance_km" DOUBLE PRECISION NOT NULL,
    "duration_min" DOUBLE PRECISION NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "route_cache_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rider_vehicles_volunteer_id_idx" ON "rider_vehicles"("volunteer_id");

-- CreateIndex
CREATE INDEX "documents_organisation_id_kind_idx" ON "documents"("organisation_id", "kind");

-- CreateIndex
CREATE INDEX "documents_volunteer_id_kind_idx" ON "documents"("volunteer_id", "kind");

-- CreateIndex
CREATE INDEX "rider_cancellations_volunteer_id_created_at_idx" ON "rider_cancellations"("volunteer_id", "created_at");

-- CreateIndex
CREATE INDEX "demand_exceptions_date_idx" ON "demand_exceptions"("date");

-- CreateIndex
CREATE UNIQUE INDEX "demand_exceptions_organisation_id_date_kind_key" ON "demand_exceptions"("organisation_id", "date", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "route_cache_from_lat_from_lng_to_lat_to_lng_key" ON "route_cache"("from_lat", "from_lng", "to_lat", "to_lng");

-- AddForeignKey
ALTER TABLE "rider_vehicles" ADD CONSTRAINT "rider_vehicles_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_vehicle_id_fkey" FOREIGN KEY ("vehicle_id") REFERENCES "rider_vehicles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_cancellations" ADD CONSTRAINT "rider_cancellations_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_cancellations" ADD CONSTRAINT "rider_cancellations_ngo_id_fkey" FOREIGN KEY ("ngo_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_exceptions" ADD CONSTRAINT "demand_exceptions_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ============================================================ data

-- Event (marquee) food categories, added at the end so existing ids never change
INSERT INTO "food_categories" ("name", "default_safe_hours", "scope", "match_group") VALUES
  ('Qorma and salan', 6, 'EVENT', 'CURRY'),
  ('Biryani and pulao', 6, 'EVENT', 'RICE'),
  ('Chinese food', 6, 'EVENT', 'CHINESE'),
  ('Starters and snacks', 4, 'EVENT', 'STARTERS'),
  ('Tikka and kababs', 6, 'EVENT', 'BBQ'),
  ('Naan and roti', 12, 'EVENT', 'BREAD'),
  ('Mithai and desserts', 24, 'EVENT', 'SWEETS'),
  ('Raita and salad', 4, 'EVENT', 'SALAD'),
  ('Beverages', 24, 'EVENT', 'DRINKS')
ON CONFLICT ("name") DO NOTHING;

-- The existing categories are the restaurant ones; equivalent dishes match across both lists
UPDATE "food_categories" SET "scope" = 'RESTAURANT' WHERE "scope" = 'ALL';
UPDATE "food_categories" SET "match_group" = 'CURRY'  WHERE "name" = 'Cooked meals';
UPDATE "food_categories" SET "match_group" = 'RICE'   WHERE "name" = 'Rice and biryani';
UPDATE "food_categories" SET "match_group" = 'BREAD'  WHERE "name" = 'Bread and bakery';
UPDATE "food_categories" SET "match_group" = 'SWEETS' WHERE "name" = 'Sweets and desserts';
UPDATE "food_categories" SET "match_group" = 'BBQ'    WHERE "name" = 'Barbecue and kababs';
UPDATE "food_categories" SET "match_group" = 'SALAD'  WHERE "name" = 'Salads and raita';
UPDATE "food_categories" SET "match_group" = 'DRINKS' WHERE "name" = 'Drinks and juices';

-- City of each donor business (Rawalpindi areas and Bahria Town are in Rawalpindi)
UPDATE "organisations" SET "city" = CASE
    WHEN "area" ILIKE '%rawalpindi%' OR "area" ILIKE 'bahria town%' THEN 'Rawalpindi'
    ELSE 'Islamabad' END
  WHERE "type" <> 'NGO';
-- Rawalpindi businesses hold a Punjab Food Authority licence
UPDATE "organisations" SET "licence_authority" = 'Punjab Food Authority'
  WHERE "type" <> 'NGO' AND "city" = 'Rawalpindi' AND "licence_authority" = 'Islamabad Food Authority';

-- Riders who already work keep working: their admin check counts as passed
UPDATE "volunteer_profiles" SET "admin_check_status" = 'VERIFIED', "admin_checked_at" = CURRENT_TIMESTAMP WHERE "approval_status" = 'VERIFIED';
UPDATE "volunteer_profiles" SET "admin_check_status" = 'REJECTED', "admin_checked_at" = CURRENT_TIMESTAMP WHERE "approval_status" = 'REJECTED';

-- Each rider's current vehicle becomes their first (active) vehicle
INSERT INTO "rider_vehicles" ("volunteer_id", "type", "max_servings", "is_active")
  SELECT "id", "vehicle_type", COALESCE("max_servings", 150), true FROM "volunteer_profiles" WHERE "vehicle_type" IS NOT NULL;

-- ============================================================ CHECK constraints (hand-written)

-- A donor business needs its licence details only once it is approved: the number now
-- comes from the certificate scan (or the admin), not from the sign-up form
ALTER TABLE "organisations" DROP CONSTRAINT "chk_donor_org_licence";
ALTER TABLE "organisations" ADD CONSTRAINT "chk_donor_org_licence" CHECK (
  "type" = 'NGO' OR "verification_status" <> 'VERIFIED' OR (
    "licence_number" IS NOT NULL AND length(trim("licence_number")) > 0 AND
    "licence_authority" IS NOT NULL AND length(trim("licence_authority")) > 0
  )
);
ALTER TABLE "organisations" ADD CONSTRAINT "chk_org_city" CHECK ("city" IS NULL OR "city" IN ('Islamabad', 'Rawalpindi'));
ALTER TABLE "organisations" ADD CONSTRAINT "chk_org_owner_cnic_last4" CHECK ("owner_cnic_last4" IS NULL OR "owner_cnic_last4" ~ '^[0-9]{4}$');

-- A document belongs to exactly one organisation or one rider, and is at most 3 MB
ALTER TABLE "documents" ADD CONSTRAINT "chk_document_owner" CHECK (("organisation_id" IS NOT NULL)::int + ("volunteer_id" IS NOT NULL)::int = 1);
ALTER TABLE "documents" ADD CONSTRAINT "chk_document_size" CHECK ("size_bytes" > 0 AND "size_bytes" <= 3145728);

-- Vehicles carry something, and a rider has at most one active vehicle
ALTER TABLE "rider_vehicles" ADD CONSTRAINT "chk_vehicle_capacity" CHECK ("max_servings" > 0);
CREATE UNIQUE INDEX "uq_rider_one_active_vehicle" ON "rider_vehicles"("volunteer_id") WHERE "is_active";

ALTER TABLE "rescue_tasks" ADD CONSTRAINT "chk_task_fare_nonneg" CHECK (("fare_rs" IS NULL OR "fare_rs" >= 0) AND ("ride_distance_km" IS NULL OR "ride_distance_km" >= 0) AND ("trip_km" IS NULL OR "trip_km" >= 0));
CREATE INDEX "rescue_tasks_trip_key_idx" ON "rescue_tasks"("trip_key");
ALTER TABLE "handover_records" ADD CONSTRAINT "chk_handover_counts_nonneg" CHECK (COALESCE("giver_quantity", 0) >= 0 AND COALESCE("receiver_quantity", 0) >= 0);
ALTER TABLE "route_cache" ADD CONSTRAINT "chk_route_nonneg" CHECK ("distance_km" >= 0 AND "duration_min" >= 0);

-- Exception days: a believable uplift, and one platform-wide row per day and kind
-- (the unique key above treats NULL organisation ids as different)
ALTER TABLE "demand_exceptions" ADD CONSTRAINT "chk_exception_uplift" CHECK ("uplift_percent" IS NULL OR "uplift_percent" BETWEEN -90 AND 500);
CREATE UNIQUE INDEX "uq_demand_exception_global" ON "demand_exceptions"("date", "kind") WHERE "organisation_id" IS NULL;
