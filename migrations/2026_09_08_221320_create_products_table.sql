-- `client_types` restringe os tipos de cliente (INDIVIDUAL/CORPORATE)
-- atendidos pelo produto. Mesmo padrão já adotado em `client_classes.allowed_person_types`:
-- PJ e PF podem ser atendidos simultaneamente.
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    supplier_id UUID NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    class_id UUID NOT NULL REFERENCES product_classes(id),
    subclass_id UUID REFERENCES product_subclasses(id),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    client_types text[] NOT NULL
        DEFAULT ARRAY['INDIVIDUAL','CORPORATE']::text[]
        CHECK (
            client_types <@ ARRAY['INDIVIDUAL','CORPORATE']::text[]
            AND cardinality(client_types) > 0
        ),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_products_supplier_code UNIQUE (supplier_id, code)
);

CREATE INDEX idx_products_supplier_id ON products (supplier_id);
CREATE INDEX idx_products_class_id ON products (class_id);
CREATE INDEX idx_products_subclass_id ON products (subclass_id);
