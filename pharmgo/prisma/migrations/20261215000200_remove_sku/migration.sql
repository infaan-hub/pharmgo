-- SKU removed from the catalogue (barcode is the single stock code).
ALTER TABLE pharmgo_medicine DROP COLUMN IF EXISTS sku;
