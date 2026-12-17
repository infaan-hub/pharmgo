-- DropForeignKey
ALTER TABLE "pharmgo_category" DROP CONSTRAINT "pharmgo_category_pharmacy_id_fkey";

-- DropForeignKey
ALTER TABLE "pharmgo_medicine" DROP CONSTRAINT "pharmgo_medicine_pharmacy_id_fkey";

-- DropForeignKey
ALTER TABLE "pharmgo_notification" DROP CONSTRAINT "pharmgo_notification_pharmacy_id_fkey";

-- DropForeignKey
ALTER TABLE "pharmgo_prescription" DROP CONSTRAINT "pharmgo_prescription_pharmacy_id_fkey";

-- DropForeignKey
ALTER TABLE "pharmgo_saleitem" DROP CONSTRAINT "pharmgo_saleitem_medicine_id_fkey";

-- DropForeignKey
ALTER TABLE "pharmgo_user" DROP CONSTRAINT "pharmgo_user_pharmacy_id_fkey";

-- AddForeignKey
ALTER TABLE "pharmgo_user" ADD CONSTRAINT "pharmgo_user_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_category" ADD CONSTRAINT "pharmgo_category_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_medicine" ADD CONSTRAINT "pharmgo_medicine_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_saleitem" ADD CONSTRAINT "pharmgo_saleitem_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmgo_medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_prescription" ADD CONSTRAINT "pharmgo_prescription_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_notification" ADD CONSTRAINT "pharmgo_notification_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
