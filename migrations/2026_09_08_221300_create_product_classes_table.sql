CREATE TABLE product_classes (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    code VARCHAR(20) NOT NULL,
    name VARCHAR(100) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_product_classes_code UNIQUE (code)
);
