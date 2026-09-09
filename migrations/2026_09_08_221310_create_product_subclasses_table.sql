CREATE TABLE product_subclasses (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    class_id UUID NOT NULL REFERENCES product_classes(id),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_product_subclasses_code UNIQUE (code)
);

CREATE INDEX idx_product_subclasses_class_id ON product_subclasses (class_id);
