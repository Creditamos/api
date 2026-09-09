CREATE TABLE supplier_subclasses (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    class_id UUID NOT NULL REFERENCES supplier_classes(id),
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_supplier_subclasses_class_id ON supplier_subclasses (class_id);