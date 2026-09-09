CREATE VIEW vw_client_network AS
SELECT
    c.id AS client_id,
    c.name AS client_name,
    c.code AS client_code,
    c.document_number,
    cc.name AS class_name,
    cs.name AS subclass_name,
    h.name AS headquarters_name,
    ma.name AS master_agent_name
FROM clients c
LEFT JOIN client_classes cc ON c.class_id = cc.id
LEFT JOIN client_subclasses cs ON c.subclass_id = cs.id
LEFT JOIN clients h ON c.headquarters_id = h.id
LEFT JOIN clients ma ON c.master_agent_id = ma.id;