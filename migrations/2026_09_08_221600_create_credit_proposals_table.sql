CREATE TABLE credit_proposals (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    client_id UUID NOT NULL REFERENCES clients(id),
    product_id UUID NOT NULL REFERENCES products(id),
    operator_id UUID REFERENCES operators(id),
    requested_amount DECIMAL(15,2) NOT NULL,
    pre_approved_limit DECIMAL(15,2),
    external_key VARCHAR(64),
    status VARCHAR(50) DEFAULT 'PENDING',
    asset_type VARCHAR(2),
    license_plate VARCHAR(20),
    down_payment DECIMAL(15,2),
    responsible_name VARCHAR(255),
    responsible_cpf VARCHAR(11),
    responsible_phone VARCHAR(20),
    responsible_email VARCHAR(255),
    acceptance_token VARCHAR(64),
    accepted_at TIMESTAMPTZ,
    portal_response JSONB,
    CONSTRAINT uq_credit_proposals_external_key UNIQUE (external_key),
    CONSTRAINT uq_credit_proposals_acceptance_token UNIQUE (acceptance_token),
    created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_credit_proposals_client_id ON credit_proposals (client_id);
CREATE INDEX idx_credit_proposals_product_id ON credit_proposals (product_id);
CREATE INDEX idx_credit_proposals_operator_id ON credit_proposals (operator_id);
CREATE INDEX idx_credit_proposals_status ON credit_proposals (status);
CREATE INDEX idx_credit_proposals_license_plate ON credit_proposals (license_plate);