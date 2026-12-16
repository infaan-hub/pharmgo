-- Medicine strength, package conversion and batch metadata.
ALTER TABLE "pharmgo_medicine" ADD COLUMN IF NOT EXISTS "strength" VARCHAR(120);
ALTER TABLE "pharmgo_medicine" ADD COLUMN IF NOT EXISTS "package_size" INTEGER;
ALTER TABLE "pharmgo_medicine" ADD COLUMN IF NOT EXISTS "package_price" DECIMAL(10, 2);
ALTER TABLE "pharmgo_medicine" ADD COLUMN IF NOT EXISTS "package_cost" DECIMAL(10, 2);
ALTER TABLE "pharmgo_medicine" ADD COLUMN IF NOT EXISTS "batch_no" VARCHAR(60);
ALTER TABLE "pharmgo_medicine" ADD COLUMN IF NOT EXISTS "expiry_date" TIMESTAMPTZ(6);
