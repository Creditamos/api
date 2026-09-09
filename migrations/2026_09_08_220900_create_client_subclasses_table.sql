-- `allowed_person_types` restringe os tipos de pessoa (INDIVIDUAL/CORPORATE)
-- permitidos para a subclasse. A regra efetiva tambem e validada na camada de
-- dominio (ClientsService / BotFlow) ao associar um Client.
CREATE TABLE client_subclasses (
    id UUID PRIMARY KEY DEFAULT uuidv7(),
    class_id UUID NOT NULL REFERENCES client_classes(id),
    code VARCHAR(20) NOT NULL UNIQUE,
    name VARCHAR(100) NOT NULL,
    allowed_person_types text[] NOT NULL
        DEFAULT ARRAY['INDIVIDUAL','CORPORATE']::text[]
        CHECK (
            allowed_person_types <@ ARRAY['INDIVIDUAL','CORPORATE']::text[]
            AND cardinality(allowed_person_types) > 0
        ),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_client_subclasses_class_id ON client_subclasses (class_id);