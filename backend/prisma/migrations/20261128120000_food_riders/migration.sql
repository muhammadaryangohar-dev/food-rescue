-- Migration 3: Food Riders (role VOLUNTEER in the code).
-- Riders give a CNIC (only a keyed fingerprint + last 4 digits are stored), vehicle and
-- capacity, emergency contact, working hours and radius, and accept the code of conduct.
-- They apply to up to 3 organisations (rider_memberships), which check the CNIC and
-- approve them. After each delivery the donor and NGO rate the rider and the rider rates
-- both (rider_ratings). Existing volunteers keep working: their new columns are empty and
-- they start off duty.


-- CreateEnum
CREATE TYPE "VehicleType" AS ENUM ('BICYCLE', 'MOTORBIKE', 'RICKSHAW', 'CAR');

-- CreateEnum
CREATE TYPE "MembershipStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'REMOVED', 'LEFT', 'EXPIRED');

-- CreateEnum
CREATE TYPE "RatingDirection" AS ENUM ('DONOR_TO_RIDER', 'NGO_TO_RIDER', 'RIDER_TO_DONOR', 'RIDER_TO_NGO');

-- AlterTable
ALTER TABLE "volunteer_profiles" ADD COLUMN     "available_from_hour" INTEGER,
ADD COLUMN     "available_to_hour" INTEGER,
ADD COLUMN     "cnic_hash" TEXT,
ADD COLUMN     "cnic_last4" TEXT,
ADD COLUMN     "conduct_accepted_at" TIMESTAMP(3),
ADD COLUMN     "emergency_contact_name" TEXT,
ADD COLUMN     "emergency_contact_phone" TEXT,
ADD COLUMN     "max_servings" INTEGER,
ADD COLUMN     "on_duty" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vehicle_type" "VehicleType",
ADD COLUMN     "work_radius_km" DOUBLE PRECISION NOT NULL DEFAULT 10;

-- CreateTable
CREATE TABLE "rider_memberships" (
    "id" SERIAL NOT NULL,
    "volunteer_id" INTEGER NOT NULL,
    "organisation_id" INTEGER NOT NULL,
    "status" "MembershipStatus" NOT NULL DEFAULT 'PENDING',
    "rider_note" TEXT,
    "decision_reason" TEXT,
    "cnic_checked_at" TIMESTAMP(3),
    "decided_by_id" INTEGER,
    "applied_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decided_at" TIMESTAMP(3),
    "cooldown_until" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rider_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rider_ratings" (
    "id" SERIAL NOT NULL,
    "task_id" INTEGER NOT NULL,
    "direction" "RatingDirection" NOT NULL,
    "volunteer_id" INTEGER NOT NULL,
    "organisation_id" INTEGER NOT NULL,
    "rater_user_id" INTEGER NOT NULL,
    "stars" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rider_ratings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rider_memberships_organisation_id_status_idx" ON "rider_memberships"("organisation_id", "status");

-- CreateIndex
CREATE INDEX "rider_memberships_status_applied_at_idx" ON "rider_memberships"("status", "applied_at");

-- CreateIndex
CREATE UNIQUE INDEX "rider_memberships_volunteer_id_organisation_id_key" ON "rider_memberships"("volunteer_id", "organisation_id");

-- CreateIndex
CREATE INDEX "rider_ratings_volunteer_id_idx" ON "rider_ratings"("volunteer_id");

-- CreateIndex
CREATE INDEX "rider_ratings_organisation_id_idx" ON "rider_ratings"("organisation_id");

-- CreateIndex
CREATE UNIQUE INDEX "rider_ratings_task_id_direction_key" ON "rider_ratings"("task_id", "direction");

-- CreateIndex
CREATE UNIQUE INDEX "volunteer_profiles_cnic_hash_key" ON "volunteer_profiles"("cnic_hash");

-- AddForeignKey
ALTER TABLE "rider_memberships" ADD CONSTRAINT "rider_memberships_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_memberships" ADD CONSTRAINT "rider_memberships_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_memberships" ADD CONSTRAINT "rider_memberships_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_ratings" ADD CONSTRAINT "rider_ratings_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "rescue_tasks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_ratings" ADD CONSTRAINT "rider_ratings_volunteer_id_fkey" FOREIGN KEY ("volunteer_id") REFERENCES "volunteer_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_ratings" ADD CONSTRAINT "rider_ratings_organisation_id_fkey" FOREIGN KEY ("organisation_id") REFERENCES "organisations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rider_ratings" ADD CONSTRAINT "rider_ratings_rater_user_id_fkey" FOREIGN KEY ("rater_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------- hand-written CHECK constraints

ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "chk_rider_max_servings" CHECK ("max_servings" IS NULL OR "max_servings" > 0);
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "chk_rider_hours" CHECK (
  ("available_from_hour" IS NULL OR "available_from_hour" BETWEEN 0 AND 23) AND
  ("available_to_hour" IS NULL OR "available_to_hour" BETWEEN 0 AND 23) AND
  (("available_from_hour" IS NULL) = ("available_to_hour" IS NULL))
);
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "chk_rider_radius" CHECK ("work_radius_km" > 0);
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "chk_rider_cnic_last4" CHECK ("cnic_last4" IS NULL OR "cnic_last4" ~ '^[0-9]{4}$');
ALTER TABLE "volunteer_profiles" ADD CONSTRAINT "chk_rider_no_shows" CHECK ("no_show_count" >= 0);

-- An approved membership always records when the CNIC was checked
ALTER TABLE "rider_memberships" ADD CONSTRAINT "chk_membership_cnic_checked" CHECK ("status" <> 'APPROVED' OR "cnic_checked_at" IS NOT NULL);

ALTER TABLE "rider_ratings" ADD CONSTRAINT "chk_rating_stars" CHECK ("stars" BETWEEN 1 AND 5);
