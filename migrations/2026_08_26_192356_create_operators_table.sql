CREATE TABLE operators (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    supplier_id UUID NOT NULL REFERENCES suppliers(id),
    full_name VARCHAR(255) NOT NULL,
    document_number VARCHAR(14) UNIQUE NOT NULL,
    identity_document VARCHAR(20),
    birth_date DATE,
    phone VARCHAR(20),
    email VARCHAR(255) UNIQUE,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_operators_supplier_id ON operators (supplier_id);
