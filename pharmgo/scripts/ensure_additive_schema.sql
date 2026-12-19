-- Additive, idempotent schema guarantees applied on every build
-- (barcode sequence + optional RLS role/policies). Safe to re-run.
-- The owner connection bypasses RLS; policies only bite when
-- ENABLE_RLS=true switches requests to the restricted role.

-- Compact per-unit barcode sequence (12-digit codes from 900000000001).
CREATE SEQUENCE IF NOT EXISTS pharmgo_unit_barcode_seq START WITH 900000000001;

-- Medicine strength + package conversion/batch metadata.
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS strength VARCHAR(120);
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS package_size INTEGER;
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS package_price DECIMAL(10, 2);
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS package_cost DECIMAL(10, 2);
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS batch_no VARCHAR(60);
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS expiry_date TIMESTAMPTZ(6);
-- Generic (active ingredient) name picked from the Tanzania generic list.
ALTER TABLE pharmgo_medicine ADD COLUMN IF NOT EXISTS generic_name VARCHAR(120);

-- Performance indexes matching prisma/schema.prisma (20261219000000_performance_indexes).
-- Every statement is idempotent so existing deployments pick them up on build.
CREATE INDEX IF NOT EXISTS "pharmgo_user_pharmacy_role_active_idx"
  ON "pharmgo_user"("pharmacy_id", "role", "is_active");
CREATE INDEX IF NOT EXISTS "pharmgo_user_role_active_idx"
  ON "pharmgo_user"("role", "is_active");
CREATE INDEX IF NOT EXISTS "pharmgo_refresh_token_user_revoked_idx"
  ON "pharmgo_refresh_token"("user_id", "revoked_at");
CREATE INDEX IF NOT EXISTS "pharmgo_category_pharmacy_name_idx"
  ON "pharmgo_category"("pharmacy_id", "name");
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
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_med_sold_primary_qty_exp_idx"
  ON "pharmgo_medicinebarcode"("medicine_id", "sold_at", "is_primary", "quantity_multiplier", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_med_batch_sold_exp_idx"
  ON "pharmgo_medicinebarcode"("medicine_id", "batch_no", "sold_at", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_sold_primary_qty_exp_idx"
  ON "pharmgo_medicinebarcode"("sold_at", "is_primary", "quantity_multiplier", "expiry_date");
CREATE INDEX IF NOT EXISTS "pharmgo_medicinebarcode_sale_created_idx"
  ON "pharmgo_medicinebarcode"("sale_id", "created_at");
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
CREATE INDEX IF NOT EXISTS "pharmgo_stockmovement_reference_idx"
  ON "pharmgo_stockmovement"("reference");
CREATE INDEX IF NOT EXISTS "pharmgo_stockmovement_sale_item_id_idx"
  ON "pharmgo_stockmovement"("sale_item_id");
CREATE INDEX IF NOT EXISTS "pharmgo_stockmovement_medicine_type_idx"
  ON "pharmgo_stockmovement"("medicine_id", "movement_type");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_user_created_idx"
  ON "pharmgo_prescription"("user_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_pharmacy_created_idx"
  ON "pharmgo_prescription"("pharmacy_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_status_created_idx"
  ON "pharmgo_prescription"("status", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_prescription_pharmacy_status_created_idx"
  ON "pharmgo_prescription"("pharmacy_id", "status", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_auditlog_actor_created_idx"
  ON "pharmgo_auditlog"("actor_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_notification_recipient_created_idx"
  ON "pharmgo_notification"("recipient_id", "created_at");
CREATE INDEX IF NOT EXISTS "pharmgo_notification_created_at_idx"
  ON "pharmgo_notification"("created_at");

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
    WITH CHECK (
      current_setting('app.role', true) = 'admin'
      OR (
        current_setting('app.role', true) = 'pharmacy'
        AND id::text = current_setting('app.pharmacy_id', true)
      )
    );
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

-- The connecting owner must be a member of the restricted role to
-- SET LOCAL ROLE into it (Neon requires this explicit grant).
DO $$
BEGIN
  EXECUTE format('GRANT pharmgo_rls TO %I', current_user);
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not grant pharmgo_rls to % (RLS role switch unavailable)', current_user;
END $$;
