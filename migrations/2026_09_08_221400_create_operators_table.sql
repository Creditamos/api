CREATE TABLE operators (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    supplier_id UUID NOT NULL REFERENCES suppliers(id),
    code VARCHAR(20) NOT NULL,
    full_name VARCHAR(255) NOT NULL,
    cpf VARCHAR(11) NOT NULL,
    rg VARCHAR(20),
    birth_date DATE,
    phone VARCHAR(20),
    email VARCHAR(255),
    region VARCHAR(80),
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_operators_code UNIQUE (code),
    CONSTRAINT uq_operators_cpf UNIQUE (cpf),
    CONSTRAINT uq_operators_email UNIQUE (email)
);

CREATE INDEX idx_operators_supplier_id ON operators (supplier_id);