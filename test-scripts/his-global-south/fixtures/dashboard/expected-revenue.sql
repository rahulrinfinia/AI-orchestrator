-- Independent calculation of the revenue figures the dashboard must show (it does not use the backend's query).
-- Compare its rows with revenue_claims_overview / revenue of the dashboard response, per range.
-- Run:  docker exec -i flowmd-postgres psql -U flowmd -d <scratch db> -At -F ' | ' < fixtures/dashboard/expected-revenue.sql
-- Columns: range | cash (patient share) | insurance (claimed) | total | invoiced | draft | today
WITH l AS (
  SELECT COALESCE(ri.rendered_at, r.created_at) d, ri.patient_amount pa, ri.claimed_amount ca, r.status st
  FROM receipt_items ri JOIN receipts r ON r.id = ri.receipt_id
  WHERE r.organization_id='00000000-0000-0000-0000-000000000001' AND r.status <> 'void' AND ri.fulfillment_status = 'rendered'
)
SELECT range,
  round(coalesce(sum(pa) FILTER (WHERE inr),0),2) AS cash,
  round(coalesce(sum(ca) FILTER (WHERE inr),0),2) AS insurance,
  round(coalesce(sum(pa+ca) FILTER (WHERE inr),0),2) AS total,
  round(coalesce(sum(pa+ca) FILTER (WHERE inr AND st='invoiced'),0),2) AS invoiced,
  round(coalesce(sum(pa+ca) FILTER (WHERE inr AND st='draft'),0),2) AS draft,
  round(coalesce(sum(pa+ca) FILTER (WHERE d >= current_date AND d < current_date+1),0),2) AS today
FROM l, (VALUES ('today'),('week'),('month'),('all')) rg(range),
LATERAL (SELECT CASE range
  WHEN 'today' THEN d >= current_date AND d < current_date+1
  WHEN 'week'  THEN d >= current_date - 6 AND d < current_date + 1
  WHEN 'month' THEN d >= current_date - 29 AND d < current_date + 1
  ELSE true END AS inr) f
GROUP BY range ORDER BY array_position(ARRAY['today','week','month','all'], range);
