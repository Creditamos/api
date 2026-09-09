CREATE TABLE suppliers (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    class_id UUID REFERENCES supplier_classes(id),
    subclass_id UUID REFERENCES supplier_subclasses(id),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_suppliers_code UNIQUE (code)
);

CREATE INDEX idx_suppliers_class_id ON suppliers (class_id);
CREATE INDEX idx_suppliers_subclass_id ON suppliers (subclass_id);