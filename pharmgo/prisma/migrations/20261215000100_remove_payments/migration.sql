-- Remove the standalone Payment model (reconciliation queue).
-- POS checkout always confirmed payment instantly, so the control number
-- moves onto the Sale itself and the pharmgo_payment table is dropped.

ALTER TABLE pharmgo_sale ADD COLUMN IF NOT EXISTS control_number VARCHAR(20);

UPDATE pharmgo_sale s
SET control_number = p.control_number
FROM pharmgo_payment p
WHERE p.sale_id = s.id
  AND (s.control_number IS NULL OR s.control_number = '');

CREATE UNIQUE INDEX IF NOT EXISTS pharmgo_sale_control_number_key
  ON pharmgo_sale(control_number);

DROP TABLE IF EXISTS pharmgo_payment CASCADE;
