CREATE MATERIALIZED VIEW mvw_supplier_performance AS
SELECT
    s.name AS supplier,
    p.name AS product,
    COUNT(cp.id) AS total_proposals,
    SUM(cp.requested_amount) AS total_requested_amount,
    SUM(CASE WHEN cp.status = 'APPROVED' THEN 1 ELSE 0 END) AS approved_proposals
FROM credit_proposals cp
JOIN products p ON cp.product_id = p.id
JOIN suppliers s ON p.supplier_id = s.id
GROUP BY s.name, p.name;

CREATE UNIQUE INDEX idx_mvw_supplier_performance ON mvw_supplier_performance (supplier, product);
