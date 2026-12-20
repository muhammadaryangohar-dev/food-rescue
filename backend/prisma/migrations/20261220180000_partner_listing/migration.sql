-- Food Rescue Partners (2026-12-20): restaurants and marquees choose to appear on the public
-- Partners page. Separate from the NGO directory switch. Only adds one column.

-- AlterTable
ALTER TABLE "organisations" ADD COLUMN     "partner_listed" BOOLEAN NOT NULL DEFAULT false;


-- Only donor businesses can be listed as partners
ALTER TABLE "organisations" ADD CONSTRAINT "chk_org_partner_listed" CHECK ("type" <> 'NGO' OR "partner_listed" = false);
