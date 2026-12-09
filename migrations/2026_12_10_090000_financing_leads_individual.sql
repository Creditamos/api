-- Pedidos de financiamento da landing são sempre de pessoa física (pedem CPF),
-- mas os enviados antes da correção chegaram sem perfil (L26).
UPDATE leads SET person_type = 'INDIVIDUAL' WHERE kind = 'FINANCING' AND person_type IS NULL;
