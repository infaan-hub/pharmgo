-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('admin', 'manager', 'dispenser', 'viewer');

-- CreateEnum
CREATE TYPE "PrescriptionStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateTable
CREATE TABLE "pharmgo_user" (
    "id" BIGSERIAL NOT NULL,
    "password" VARCHAR(128) NOT NULL,
    "last_login" TIMESTAMPTZ(6),
    "is_superuser" BOOLEAN NOT NULL DEFAULT false,
    "username" VARCHAR(150) NOT NULL,
    "first_name" VARCHAR(150) NOT NULL DEFAULT '',
    "last_name" VARCHAR(150) NOT NULL DEFAULT '',
    "is_staff" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "date_joined" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "phone" VARCHAR(20) NOT NULL,
    "full_name" VARCHAR(255) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "address" TEXT,
    "role" "Role" NOT NULL DEFAULT 'dispenser',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "profile_image_content_type" VARCHAR(100) NOT NULL DEFAULT '',
    "profile_image_data" BYTEA,
    "profile_image_name" VARCHAR(255) NOT NULL DEFAULT '',
    "pharmacy_id" BIGINT,
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "login_locked_at" TIMESTAMPTZ(6),
    "last_login_device_id" VARCHAR(80),
    "last_login_ip" VARCHAR(64),

    CONSTRAINT "pharmgo_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_pharmacy" (
    "id" BIGSERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "location" VARCHAR(255) NOT NULL DEFAULT '',
    "phone" VARCHAR(20) NOT NULL DEFAULT '',
    "licence_number" VARCHAR(80) NOT NULL DEFAULT '',
    "licence_expiry_date" TIMESTAMPTZ(6),
    "image_data" BYTEA,
    "image_name" VARCHAR(255) NOT NULL DEFAULT '',
    "image_content_type" VARCHAR(100) NOT NULL DEFAULT '',
    "subscription_start_at" TIMESTAMPTZ(6),
    "subscription_end_at" TIMESTAMPTZ(6),
    "subscription_bonus_days" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_pharmacy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_refresh_token" (
    "id" TEXT NOT NULL,
    "jti" TEXT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by" TEXT,

    CONSTRAINT "pharmgo_refresh_token_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_category" (
    "id" BIGSERIAL NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "pharmacy_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_medicine" (
    "id" BIGSERIAL NOT NULL,
    "name" VARCHAR(255) NOT NULL,
    "slug" VARCHAR(255) NOT NULL,
    "sku" VARCHAR(80),
    "brand" VARCHAR(120),
    "unit_of_measure" VARCHAR(32) DEFAULT 'each',
    "category_id" BIGINT,
    "pharmacy_id" BIGINT,
    "price" DECIMAL(10,2) NOT NULL,
    "cost_price" DECIMAL(10,2) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "barcode" VARCHAR(100) NOT NULL,
    "barcode_label_size" VARCHAR(10) NOT NULL DEFAULT '40x25',
    "requires_prescription" BOOLEAN NOT NULL DEFAULT false,
    "dosage_options" JSONB NOT NULL DEFAULT '{}',
    "image" TEXT,
    "image_data" BYTEA,
    "image_name" VARCHAR(255) NOT NULL DEFAULT '',
    "image_content_type" VARCHAR(100) NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_medicine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_medicinebarcode" (
    "id" TEXT NOT NULL,
    "medicine_id" BIGINT NOT NULL,
    "barcode" VARCHAR(100) NOT NULL,
    "legacy_barcode" VARCHAR(100),
    "barcode_type" VARCHAR(20) NOT NULL DEFAULT 'code128',
    "unit_id" VARCHAR(50),
    "quantity_multiplier" DECIMAL(10,3) NOT NULL DEFAULT 1,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "batch_no" VARCHAR(60),
    "expiry_date" TIMESTAMPTZ(6),
    "sold_at" TIMESTAMPTZ(6),
    "sale_id" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmgo_medicinebarcode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_sale" (
    "id" BIGSERIAL NOT NULL,
    "idempotency_key" VARCHAR(100),
    "user_id" BIGINT,
    "prescription_id" BIGINT,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "tax" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "final_amount" DECIMAL(12,2) NOT NULL,
    "payment_method" VARCHAR(50) NOT NULL,
    "payment_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "terms_accepted" BOOLEAN NOT NULL DEFAULT false,
    "delivery_location" TEXT,
    "customer_full_name" VARCHAR(255) NOT NULL DEFAULT '',
    "customer_email" TEXT NOT NULL DEFAULT '',
    "customer_phone" VARCHAR(20) NOT NULL DEFAULT '',
    "customer_address" TEXT NOT NULL DEFAULT '',
    "status" VARCHAR(30) NOT NULL DEFAULT 'pending_payment',
    "date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_sale_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_saleitem" (
    "id" BIGSERIAL NOT NULL,
    "sale_id" BIGINT NOT NULL,
    "medicine_id" BIGINT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_saleitem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_stockmovement" (
    "id" BIGSERIAL NOT NULL,
    "medicine_id" BIGINT NOT NULL,
    "sale_item_id" BIGINT,
    "performed_by_id" BIGINT,
    "reference" VARCHAR(120),
    "notes" TEXT,
    "quantity" INTEGER NOT NULL,
    "movement_type" VARCHAR(24) NOT NULL,
    "date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_stockmovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_payment" (
    "id" BIGSERIAL NOT NULL,
    "control_number" VARCHAR(20) NOT NULL,
    "payment_method" VARCHAR(50) NOT NULL DEFAULT 'mobile_money',
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "sale_id" BIGINT NOT NULL,
    "confirmed_by_id" BIGINT,
    "proof_image_data" BYTEA,
    "proof_image_name" VARCHAR(255) NOT NULL DEFAULT '',
    "proof_image_content_type" VARCHAR(100) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_prescription" (
    "id" BIGSERIAL NOT NULL,
    "user_id" BIGINT NOT NULL,
    "pharmacy_id" BIGINT,
    "patient_name" VARCHAR(255) NOT NULL DEFAULT '',
    "patient_phone" VARCHAR(20) NOT NULL DEFAULT '',
    "image" TEXT,
    "file" TEXT,
    "image_data" BYTEA,
    "image_name" VARCHAR(255) NOT NULL DEFAULT '',
    "image_content_type" VARCHAR(100) NOT NULL DEFAULT '',
    "status" "PrescriptionStatus" NOT NULL DEFAULT 'pending',
    "pharmacist_notes" TEXT NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_prescription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_auditlog" (
    "id" TEXT NOT NULL,
    "actor_id" BIGINT,
    "action" VARCHAR(80) NOT NULL,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" VARCHAR(80) NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmgo_auditlog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_notification" (
    "id" TEXT NOT NULL,
    "recipient_id" BIGINT NOT NULL,
    "pharmacy_id" BIGINT,
    "type" VARCHAR(40) NOT NULL,
    "severity" VARCHAR(20) NOT NULL DEFAULT 'info',
    "title" VARCHAR(160) NOT NULL,
    "body" VARCHAR(500) NOT NULL DEFAULT '',
    "link_path" VARCHAR(255),
    "entity_type" VARCHAR(50),
    "entity_id" VARCHAR(80),
    "dedupe_key" VARCHAR(180),
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pharmgo_notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pharmgo_pushsubscription" (
    "id" TEXT NOT NULL,
    "user_id" BIGINT NOT NULL,
    "endpoint" VARCHAR(1024) NOT NULL,
    "p256dh" VARCHAR(255) NOT NULL,
    "auth" VARCHAR(255) NOT NULL,
    "user_agent" VARCHAR(512),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pharmgo_pushsubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "_MedicineToPrescription" (
    "A" BIGINT NOT NULL,
    "B" BIGINT NOT NULL,

    CONSTRAINT "_MedicineToPrescription_AB_pkey" PRIMARY KEY ("A","B")
);

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_user_username_key" ON "pharmgo_user"("username");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_user_phone_key" ON "pharmgo_user"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_user_email_key" ON "pharmgo_user"("email");

-- CreateIndex
CREATE INDEX "pharmgo_user_pharmacy_id_role_idx" ON "pharmgo_user"("pharmacy_id", "role");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_refresh_token_jti_key" ON "pharmgo_refresh_token"("jti");

-- CreateIndex
CREATE INDEX "pharmgo_refresh_token_user_id_idx" ON "pharmgo_refresh_token"("user_id");

-- CreateIndex
CREATE INDEX "pharmgo_refresh_token_expires_at_idx" ON "pharmgo_refresh_token"("expires_at");

-- CreateIndex
CREATE INDEX "pharmgo_category_pharmacy_id_idx" ON "pharmgo_category"("pharmacy_id");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_medicine_slug_key" ON "pharmgo_medicine"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_medicine_sku_key" ON "pharmgo_medicine"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_medicine_barcode_key" ON "pharmgo_medicine"("barcode");

-- CreateIndex
CREATE INDEX "pharmgo_medicine_pharmacy_id_is_active_idx" ON "pharmgo_medicine"("pharmacy_id", "is_active");

-- CreateIndex
CREATE INDEX "pharmgo_medicine_category_id_idx" ON "pharmgo_medicine"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_medicinebarcode_barcode_key" ON "pharmgo_medicinebarcode"("barcode");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_medicinebarcode_legacy_barcode_key" ON "pharmgo_medicinebarcode"("legacy_barcode");

-- CreateIndex
CREATE INDEX "pharmgo_medicinebarcode_medicine_id_idx" ON "pharmgo_medicinebarcode"("medicine_id");

-- CreateIndex
CREATE INDEX "pharmgo_medicinebarcode_medicine_id_sold_at_idx" ON "pharmgo_medicinebarcode"("medicine_id", "sold_at");

-- CreateIndex
CREATE INDEX "pharmgo_medicinebarcode_sale_id_idx" ON "pharmgo_medicinebarcode"("sale_id");

-- CreateIndex
CREATE INDEX "pharmgo_medicinebarcode_expiry_date_idx" ON "pharmgo_medicinebarcode"("expiry_date");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_sale_idempotency_key_key" ON "pharmgo_sale"("idempotency_key");

-- CreateIndex
CREATE INDEX "pharmgo_sale_status_created_at_idx" ON "pharmgo_sale"("status", "created_at");

-- CreateIndex
CREATE INDEX "pharmgo_sale_user_id_created_at_idx" ON "pharmgo_sale"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "pharmgo_saleitem_sale_id_idx" ON "pharmgo_saleitem"("sale_id");

-- CreateIndex
CREATE INDEX "pharmgo_saleitem_medicine_id_idx" ON "pharmgo_saleitem"("medicine_id");

-- CreateIndex
CREATE INDEX "pharmgo_stockmovement_medicine_id_date_idx" ON "pharmgo_stockmovement"("medicine_id", "date");

-- CreateIndex
CREATE INDEX "pharmgo_stockmovement_date_idx" ON "pharmgo_stockmovement"("date");

-- CreateIndex
CREATE INDEX "pharmgo_stockmovement_performed_by_id_date_idx" ON "pharmgo_stockmovement"("performed_by_id", "date");

-- CreateIndex
CREATE INDEX "pharmgo_stockmovement_movement_type_date_idx" ON "pharmgo_stockmovement"("movement_type", "date");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_payment_control_number_key" ON "pharmgo_payment"("control_number");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_payment_sale_id_key" ON "pharmgo_payment"("sale_id");

-- CreateIndex
CREATE INDEX "pharmgo_payment_status_created_at_idx" ON "pharmgo_payment"("status", "created_at");

-- CreateIndex
CREATE INDEX "pharmgo_prescription_user_id_idx" ON "pharmgo_prescription"("user_id");

-- CreateIndex
CREATE INDEX "pharmgo_prescription_pharmacy_id_idx" ON "pharmgo_prescription"("pharmacy_id");

-- CreateIndex
CREATE INDEX "pharmgo_auditlog_entity_type_entity_id_idx" ON "pharmgo_auditlog"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "pharmgo_auditlog_created_at_idx" ON "pharmgo_auditlog"("created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_notification_dedupe_key_key" ON "pharmgo_notification"("dedupe_key");

-- CreateIndex
CREATE INDEX "pharmgo_notification_recipient_id_is_read_created_at_idx" ON "pharmgo_notification"("recipient_id", "is_read", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "pharmgo_pushsubscription_endpoint_key" ON "pharmgo_pushsubscription"("endpoint");

-- CreateIndex
CREATE INDEX "pharmgo_pushsubscription_user_id_idx" ON "pharmgo_pushsubscription"("user_id");

-- CreateIndex
CREATE INDEX "_MedicineToPrescription_B_index" ON "_MedicineToPrescription"("B");

-- AddForeignKey
ALTER TABLE "pharmgo_user" ADD CONSTRAINT "pharmgo_user_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_refresh_token" ADD CONSTRAINT "pharmgo_refresh_token_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "pharmgo_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_category" ADD CONSTRAINT "pharmgo_category_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_medicine" ADD CONSTRAINT "pharmgo_medicine_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "pharmgo_category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_medicine" ADD CONSTRAINT "pharmgo_medicine_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_medicinebarcode" ADD CONSTRAINT "pharmgo_medicinebarcode_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmgo_medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_medicinebarcode" ADD CONSTRAINT "pharmgo_medicinebarcode_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "pharmgo_sale"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_sale" ADD CONSTRAINT "pharmgo_sale_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "pharmgo_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_sale" ADD CONSTRAINT "pharmgo_sale_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "pharmgo_prescription"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_saleitem" ADD CONSTRAINT "pharmgo_saleitem_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "pharmgo_sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_saleitem" ADD CONSTRAINT "pharmgo_saleitem_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmgo_medicine"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_stockmovement" ADD CONSTRAINT "pharmgo_stockmovement_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "pharmgo_medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_stockmovement" ADD CONSTRAINT "pharmgo_stockmovement_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "pharmgo_saleitem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_stockmovement" ADD CONSTRAINT "pharmgo_stockmovement_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "pharmgo_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_payment" ADD CONSTRAINT "pharmgo_payment_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "pharmgo_sale"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_payment" ADD CONSTRAINT "pharmgo_payment_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "pharmgo_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_prescription" ADD CONSTRAINT "pharmgo_prescription_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "pharmgo_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_prescription" ADD CONSTRAINT "pharmgo_prescription_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_auditlog" ADD CONSTRAINT "pharmgo_auditlog_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "pharmgo_user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_notification" ADD CONSTRAINT "pharmgo_notification_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "pharmgo_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_notification" ADD CONSTRAINT "pharmgo_notification_pharmacy_id_fkey" FOREIGN KEY ("pharmacy_id") REFERENCES "pharmgo_pharmacy"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pharmgo_pushsubscription" ADD CONSTRAINT "pharmgo_pushsubscription_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "pharmgo_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_MedicineToPrescription" ADD CONSTRAINT "_MedicineToPrescription_A_fkey" FOREIGN KEY ("A") REFERENCES "pharmgo_medicine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "_MedicineToPrescription" ADD CONSTRAINT "_MedicineToPrescription_B_fkey" FOREIGN KEY ("B") REFERENCES "pharmgo_prescription"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Compact per-unit barcode sequence (12-digit codes from 900000000001).
CREATE SEQUENCE IF NOT EXISTS pharmgo_unit_barcode_seq START WITH 900000000001;

-- ---------------------------------------------------------------------------
-- Row-Level Security (optional enforcement layer, ENABLE_RLS=true).
-- Restricted role + policies keyed on app.role / app.user_id /
-- app.pharmacy_id set by lib/rls.ts inside each request transaction.
-- The owner role keeps BYPASSRLS for migrations/seed/public routes.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pharmgo_rls') THEN
    CREATE ROLE pharmgo_rls NOLOGIN;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO pharmgo_rls;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO pharmgo_rls;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO pharmgo_rls;

ALTER TABLE pharmgo_user ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_pharmacy ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_refresh_token ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_category ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_medicine ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_medicinebarcode ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_sale ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_saleitem ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_stockmovement ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_payment ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_prescription ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_auditlog ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_notification ENABLE ROW LEVEL SECURITY;
ALTER TABLE pharmgo_pushsubscription ENABLE ROW LEVEL SECURITY;

-- Helper predicates use current_setting('app.role'|'app.user_id'|'app.pharmacy_id').
-- user: self, admin, viewer, or same-pharmacy staff roster visibility.
DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_user_policy ON pharmgo_user';
  CREATE POLICY pharmgo_user_policy ON pharmgo_user
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR id::text = current_setting('app.user_id', true)
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR id::text = current_setting('app.user_id', true)
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_pharmacy_policy ON pharmgo_pharmacy';
  CREATE POLICY pharmgo_pharmacy_policy ON pharmgo_pharmacy
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR id::text = current_setting('app.pharmacy_id', true)
    )
    WITH CHECK (current_setting('app.role', true) = 'admin');
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_refresh_token_policy ON pharmgo_refresh_token';
  CREATE POLICY pharmgo_refresh_token_policy ON pharmgo_refresh_token
    USING (user_id::text = current_setting('app.user_id', true) OR current_setting('app.role', true) = 'admin')
    WITH CHECK (user_id::text = current_setting('app.user_id', true) OR current_setting('app.role', true) = 'admin');
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_category_policy ON pharmgo_category';
  CREATE POLICY pharmgo_category_policy ON pharmgo_category
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR pharmacy_id IS NULL
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_medicine_policy ON pharmgo_medicine';
  CREATE POLICY pharmgo_medicine_policy ON pharmgo_medicine
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_medicinebarcode_policy ON pharmgo_medicinebarcode';
  CREATE POLICY pharmgo_medicinebarcode_policy ON pharmgo_medicinebarcode
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR EXISTS (SELECT 1 FROM pharmgo_medicine m WHERE m.id = medicine_id AND m.pharmacy_id::text = current_setting('app.pharmacy_id', true))
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR EXISTS (SELECT 1 FROM pharmgo_medicine m WHERE m.id = medicine_id AND m.pharmacy_id::text = current_setting('app.pharmacy_id', true))
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_sale_policy ON pharmgo_sale';
  CREATE POLICY pharmgo_sale_policy ON pharmgo_sale
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR user_id::text = current_setting('app.user_id', true)
      OR EXISTS (SELECT 1 FROM pharmgo_user u WHERE u.id = user_id AND u.pharmacy_id::text = current_setting('app.pharmacy_id', true))
      OR EXISTS (SELECT 1 FROM pharmgo_saleitem si JOIN pharmgo_medicine m ON m.id = si.medicine_id WHERE si.sale_id = pharmgo_sale.id AND m.pharmacy_id::text = current_setting('app.pharmacy_id', true))
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR user_id::text = current_setting('app.user_id', true)
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_saleitem_policy ON pharmgo_saleitem';
  CREATE POLICY pharmgo_saleitem_policy ON pharmgo_saleitem
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR EXISTS (SELECT 1 FROM pharmgo_sale s WHERE s.id = pharmgo_saleitem.sale_id AND (s.user_id::text = current_setting('app.user_id', true) OR EXISTS (SELECT 1 FROM pharmgo_user u WHERE u.id = s.user_id AND u.pharmacy_id::text = current_setting('app.pharmacy_id', true))))
    )
    WITH CHECK (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR EXISTS (SELECT 1 FROM pharmgo_sale s WHERE s.id = pharmgo_saleitem.sale_id AND s.user_id::text = current_setting('app.user_id', true))
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_stockmovement_policy ON pharmgo_stockmovement';
  CREATE POLICY pharmgo_stockmovement_policy ON pharmgo_stockmovement
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR EXISTS (SELECT 1 FROM pharmgo_medicine m WHERE m.id = medicine_id AND m.pharmacy_id::text = current_setting('app.pharmacy_id', true))
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR EXISTS (SELECT 1 FROM pharmgo_medicine m WHERE m.id = medicine_id AND m.pharmacy_id::text = current_setting('app.pharmacy_id', true))
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_payment_policy ON pharmgo_payment';
  CREATE POLICY pharmgo_payment_policy ON pharmgo_payment
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR EXISTS (SELECT 1 FROM pharmgo_sale s WHERE s.id = pharmgo_payment.sale_id AND (s.user_id::text = current_setting('app.user_id', true) OR EXISTS (SELECT 1 FROM pharmgo_user u WHERE u.id = s.user_id AND u.pharmacy_id::text = current_setting('app.pharmacy_id', true))))
    )
    WITH CHECK (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR EXISTS (SELECT 1 FROM pharmgo_sale s WHERE s.id = pharmgo_payment.sale_id AND s.user_id::text = current_setting('app.user_id', true))
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_prescription_policy ON pharmgo_prescription';
  CREATE POLICY pharmgo_prescription_policy ON pharmgo_prescription
    USING (
      current_setting('app.role', true) IN ('admin', 'viewer')
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
      OR user_id::text = current_setting('app.user_id', true)
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR pharmacy_id::text = current_setting('app.pharmacy_id', true)
      OR user_id::text = current_setting('app.user_id', true)
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_auditlog_policy ON pharmgo_auditlog';
  CREATE POLICY pharmgo_auditlog_policy ON pharmgo_auditlog
    USING (
      current_setting('app.role', true) = 'admin'
      OR actor_id::text = current_setting('app.user_id', true)
    )
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR actor_id::text = current_setting('app.user_id', true)
    );
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_notification_policy ON pharmgo_notification';
  CREATE POLICY pharmgo_notification_policy ON pharmgo_notification
    USING (recipient_id::text = current_setting('app.user_id', true) OR current_setting('app.role', true) = 'admin')
    WITH CHECK (recipient_id::text = current_setting('app.user_id', true) OR current_setting('app.role', true) = 'admin');
END $$;

DO $$
BEGIN
  EXECUTE 'DROP POLICY IF EXISTS pharmgo_pushsubscription_policy ON pharmgo_pushsubscription';
  CREATE POLICY pharmgo_pushsubscription_policy ON pharmgo_pushsubscription
    USING (user_id::text = current_setting('app.user_id', true) OR current_setting('app.role', true) = 'admin')
    WITH CHECK (user_id::text = current_setting('app.user_id', true) OR current_setting('app.role', true) = 'admin');
END $$;

-- ---------------------------------------------------------------------------
-- Recursion-safe policy helpers. sale <-> saleitem policies referencing each
-- other directly cause "infinite recursion detected in policy" at query
-- time; these SECURITY DEFINER functions (running as the bypass-RLS owner)
-- break the cycle.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION pharmgo_medicine_pharmacy_text(bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT pharmacy_id::text FROM pharmgo_medicine WHERE id = $1 $$;

CREATE OR REPLACE FUNCTION pharmgo_user_pharmacy_text(bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT pharmacy_id::text FROM pharmgo_user WHERE id = $1 $$;

CREATE OR REPLACE FUNCTION pharmgo_sale_cashier_text(bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT user_id::text FROM pharmgo_sale WHERE id = $1 $$;

CREATE OR REPLACE FUNCTION pharmgo_sale_cashier_pharmacy_text(bigint)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT u.pharmacy_id::text FROM pharmgo_sale s JOIN pharmgo_user u ON u.id = s.user_id WHERE s.id = $1 $$;

CREATE OR REPLACE FUNCTION pharmgo_sale_has_pharmacy_medicine(bigint, text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$ SELECT EXISTS (SELECT 1 FROM pharmgo_saleitem si JOIN pharmgo_medicine m ON m.id = si.medicine_id WHERE si.sale_id = $1 AND m.pharmacy_id::text = $2) $$;

DROP POLICY IF EXISTS pharmgo_medicinebarcode_policy ON pharmgo_medicinebarcode;
CREATE POLICY pharmgo_medicinebarcode_policy ON pharmgo_medicinebarcode
  USING (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR pharmgo_medicine_pharmacy_text(medicine_id) = current_setting('app.pharmacy_id', true)
  )
  WITH CHECK (
    current_setting('app.role', true) = 'admin'
    OR pharmgo_medicine_pharmacy_text(medicine_id) = current_setting('app.pharmacy_id', true)
  );

DROP POLICY IF EXISTS pharmgo_sale_policy ON pharmgo_sale;
CREATE POLICY pharmgo_sale_policy ON pharmgo_sale
  USING (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR user_id::text = current_setting('app.user_id', true)
    OR pharmgo_user_pharmacy_text(user_id) = current_setting('app.pharmacy_id', true)
    OR pharmgo_sale_has_pharmacy_medicine(id, current_setting('app.pharmacy_id', true))
  )
  WITH CHECK (
    current_setting('app.role', true) = 'admin'
    OR user_id::text = current_setting('app.user_id', true)
  );

DROP POLICY IF EXISTS pharmgo_saleitem_policy ON pharmgo_saleitem;
CREATE POLICY pharmgo_saleitem_policy ON pharmgo_saleitem
  USING (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR pharmgo_sale_cashier_text(sale_id) = current_setting('app.user_id', true)
    OR pharmgo_sale_cashier_pharmacy_text(sale_id) = current_setting('app.pharmacy_id', true)
    OR pharmgo_sale_has_pharmacy_medicine(sale_id, current_setting('app.pharmacy_id', true))
  )
  WITH CHECK (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR pharmgo_sale_cashier_text(sale_id) = current_setting('app.user_id', true)
  );

DROP POLICY IF EXISTS pharmgo_stockmovement_policy ON pharmgo_stockmovement;
CREATE POLICY pharmgo_stockmovement_policy ON pharmgo_stockmovement
  USING (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR pharmgo_medicine_pharmacy_text(medicine_id) = current_setting('app.pharmacy_id', true)
  )
  WITH CHECK (
    current_setting('app.role', true) = 'admin'
    OR pharmgo_medicine_pharmacy_text(medicine_id) = current_setting('app.pharmacy_id', true)
  );

DROP POLICY IF EXISTS pharmgo_payment_policy ON pharmgo_payment;
CREATE POLICY pharmgo_payment_policy ON pharmgo_payment
  USING (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR pharmgo_sale_cashier_text(sale_id) = current_setting('app.user_id', true)
    OR pharmgo_sale_cashier_pharmacy_text(sale_id) = current_setting('app.pharmacy_id', true)
    OR pharmgo_sale_has_pharmacy_medicine(sale_id, current_setting('app.pharmacy_id', true))
  )
  WITH CHECK (
    current_setting('app.role', true) IN ('admin', 'viewer')
    OR pharmgo_sale_cashier_text(sale_id) = current_setting('app.user_id', true)
  );
-- The connecting owner must be a member of the restricted role to
-- SET LOCAL ROLE into it (Neon requires this explicit grant).
DO $$
BEGIN
  EXECUTE format('GRANT pharmgo_rls TO %I', current_user);
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not grant pharmgo_rls to % (RLS role switch unavailable)', current_user;
END $$;
