-- Full CNIC (2026-12-20): stored encrypted so the admin and the rider's NGOs can see the whole
-- number. Only adds two nullable columns.

-- AlterTable
ALTER TABLE "organisations" ADD COLUMN     "owner_cnic_encrypted" TEXT;

-- AlterTable
ALTER TABLE "volunteer_profiles" ADD COLUMN     "cnic_encrypted" TEXT;

