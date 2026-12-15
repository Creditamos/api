-- F03: nomes da lista do Giuliano. O 1.1 é o parceiro CLT vinculado a uma
-- empresa cadastrada (Consultor) e o 1.4 é a PJ com filiais (Locadora).
-- Os códigos 1.x continuam os mesmos (fecha o P58).
UPDATE client_subclasses SET name = 'Parceiro Consultor' WHERE code = '1.1';
UPDATE client_subclasses SET name = 'Parceiro Locadora' WHERE code = '1.4';
