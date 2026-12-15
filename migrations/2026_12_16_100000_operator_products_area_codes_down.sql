ALTER TABLE operators DROP COLUMN last_assigned_at;
DROP INDEX uq_operators_default_per_supplier;
ALTER TABLE operators DROP COLUMN is_default;
DROP TABLE operator_area_codes;
DROP TABLE operator_products;
