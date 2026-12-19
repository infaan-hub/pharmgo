-- Performance indexes aligned with hot read/write query shapes.
-- Idempotent so this migration can also be applied safely outside the
-- migration runner (mirrored in scripts/ensure_additive_schema.sql).

-- Accounts & tenancy ---------------------------------------------------------
CREATE INDEX IF NOT EXISTS "pharmgo_user_pharmacy_role_active_idx"
  ON "pharmgo_user"("pharmacy_id", "role", "is_active");
CREATE INDEX IF NOT EXISTS "pharmgo_user_role_active_idx"
  ON "pharmgo_user"("role", "is_active");
CREATE INDEX IF NOT EXISTS "pharmgo_refresh_token_user_revoked_idx"
  ON "pharmgo_refresh_token"("user_id", "revoked_at");
CREATE INDEX IF NOT EXISTS "pharmgo_category_pharmacy_name_idx"
  ON "pharmgo_category"("pharmacy_id", "name");

-- Catalogue ------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS "pharmgo_medicine_pharmacy_active_name_idx"
  ON "pharmgo_medicine"("pharmacy_id", "is_active", "name");
CREATE INDEX IF NOT EXISTS "pharmgo_medicine_pharmacy_active_qty_idx"
  ON "pharmgo_medicine"("pharmacy_id", "is_active", "quantity");
CREATE INDEX IF NOT EXISTS "pharmgo_medicine_pharmacy_active_expiry_idx"
  ON "pharmgo_medicine"("pharmacy_id", "is_active", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicine_active_name_idx"
  ON "pharmgo_medicine"("is_active", "name");
CREATE INDEX IF NOT EXISTS "pharmgo_medicine_active_qty_idx"
  ON "pharmgo_medicine"("is_active", "quantity");
CREATE INDEX IF NOT EXISTS "pharmgo_medicine_active_expiry_idx"
  ON "pharmgo_medicine"("is_active", "expiry_date");

-- Unit barcode labels (FEFO consumption, batch matching, expired listings) ----
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_med_sold_primary_qty_exp_idx"
  ON "pharmgo_medicinebarcode"("medicine_id", "sold_at", "is_primary", "quantity_multiplier", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_med_batch_sold_exp_idx"
  ON "pharmgo_medicinebarcode"("medicine_id", "batch_no", "sold_at", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_sold_primary_qty_exp_idx"
  ON "pharmgo_medicinebarcode"("sold_at", "is_primary", "quantity_multiplier", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_sale_created_idx"
  ON "pharmgo_medicinebarcode"("sale_id", "created_at");

-- Sales & sale items ---------------------------------------------------------
CREATE INDEX IF NOT EXISTS "pharmgo_sale_created_at_id_idx"
  ON "pharmgo_sale"("created_at", "id");
CREATE INDEX IF NOT EXISTS "pharmgo_sale_payment_confirmed_created_idx"
  ON "pharmgo_sale"("payment_confirmed", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_sale_prescription_id_idx"
  ON "pharmgo_sale"("prescription_id");
CREATE INDEX IF NOT EXISTS "pharmgo_saleitem_medicine_sale_idx"
  ON "pharmgo_saleitem"("medicine_id", "sale_id");
CREATE INDEX IF NOT EXISTS "pharmgo_saleitem_medicine_created_idx"
  ON "pharmgo_saleitem"("medicine_id", "created_at");

-- Stock movements (return lookups, sale links, typed history) ----------------
CREATE INDEX IF NOT EXISTS "pharmgo_stockmovement_reference_idx"
  ON "pharmgo_stockmovement"("reference");
CREATE INDEX IF NOT EXISTS "pharmgo_stockmovement_sale_item_id_idx"
  ON "pharmgo_stockmovement"("sale_item_id");
CREATE INDEX IF NOT EXISTS "pharmgo_stockmovement_medicine_type_idx"
  ON "pharmgo_stockmovement"("medicine_id", "movement_type");

-- Prescriptions --------------------------------------------------------------
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_user_created_idx"
  ON "pharmgo_prescription"("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_pharmacy_created_idx"
  ON "pharmgo_prescription"("pharmacy_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_status_created_idx"
  ON "pharmgo_prescription"("status", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_pharmacy_status_created_idx"
  ON "pharmgo_prescription"("pharmacy_id", "status", "created_at");

-- Audit & notifications ------------------------------------------------------
CREATE INDEX IF NOT EXISTS "pharmgo_auditlog_actor_created_idx"
  ON "pharmgo_auditlog"("actor_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_notification_recipient_created_idx"
  ON "pharmgo_notification"("recipient_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_notification_created_at_idx"
  ON "pharmgo_notification"("created_at");
