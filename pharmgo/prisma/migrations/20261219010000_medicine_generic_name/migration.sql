-- Generic (active ingredient) name on medicines, picked from the
-- Tanzania generic medicines reference list.
ALTER TABLE "pharmgo_medicine" ADD COLUMN "generic_name" VARCHAR(120);
