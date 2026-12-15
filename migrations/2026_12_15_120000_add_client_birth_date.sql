-- F12: data de nascimento do indicado, pedida pelo bot. Mostra que o parceiro
-- conhece a pessoa e serve para a faixa etária do Seguro Saúde (F24).
ALTER TABLE clients ADD COLUMN birth_date DATE;
