ALTER TABLE credit_proposals ADD COLUMN partner_id UUID REFERENCES clients(id) ON DELETE SET NULL;
