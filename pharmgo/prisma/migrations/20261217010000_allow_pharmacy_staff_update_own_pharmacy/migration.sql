-- Allow pharmacy-scoped staff to update their own pharmacy record.
-- Application routes restrict managers to contact details and the pharmacy image.
DROP POLICY IF EXISTS pharmgo_pharmacy_policy ON pharmgo_pharmacy;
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
