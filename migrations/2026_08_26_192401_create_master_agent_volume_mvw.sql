CREATE MATERIALIZED VIEW mvw_master_agent_volume AS
SELECT
    ma.name AS master_agent,
    COUNT(cp.id) AS total_network_operations,
    SUM(cp.requested_amount) AS total_network_amount
FROM credit_proposals cp
JOIN clients c ON cp.client_id = c.id
JOIN clients ma ON c.master_agent_id = ma.id
WHERE cp.status = 'APPROVED'
GROUP BY ma.name;

CREATE UNIQUE INDEX idx_mvw_master_agent_volume ON mvw_master_agent_volume (master_agent);
