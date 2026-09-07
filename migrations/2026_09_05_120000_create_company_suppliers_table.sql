CREATE TABLE company_suppliers (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    headquarters_id UUID NOT NULL REFERENCES clients(id),
    supplier_id UUID NOT NULL REFERENCES suppliers(id),
    is_active BOOLEAN DEFAULT true,
    margin_rate DECIMAL(10,4) DEFAULT 0,
    max_term INTEGER,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_company_suppliers_headquarters_supplier UNIQUE (headquarters_id, supplier_id)
);

CREATE INDEX idx_company_suppliers_headquarters_id ON company_suppliers (headquarters_id);
CREATE INDEX idx_company_suppliers_supplier_id ON company_suppliers (supplier_id);