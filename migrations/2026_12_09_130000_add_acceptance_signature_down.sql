ALTER TABLE credit_proposals DROP COLUMN IF EXISTS acceptance_signature_key;
ALTER TABLE clients DROP COLUMN IF EXISTS signature_updated_at;
ALTER TABLE clients DROP COLUMN IF EXISTS signature_key;
