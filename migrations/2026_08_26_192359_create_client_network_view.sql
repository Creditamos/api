CREATE VIEW vw_client_network AS
SELECT
    c.id AS client_id,
    c.name AS client_name,
    c.document_number,
    c.category,
    c.subcategory,
    h.name AS headquarters_name,
    ma.name AS master_agent_name
FROM clients c
LEFT JOIN clients h ON c.headquarters_id = h.id
LEFT JOIN clients ma ON c.master_agent_id = ma.id;
