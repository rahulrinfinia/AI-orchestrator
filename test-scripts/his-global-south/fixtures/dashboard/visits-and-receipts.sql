-- Dashboard fixtures for the manual tests. SCRATCH DATABASES ONLY: the guard below stops the file anywhere else.
-- Adds, to the demo organisation "Flow Health" (00000000-0000-0000-0000-000000000001):
--   * 48 visits created TODAY, spread over all 24 hours, mixed visit types and statuses (intake/triage included)
--   * 4 receipts with 9 lines that exercise every revenue rule (see the guide, section D)
-- Run:  docker exec -i flowmd-postgres psql -U flowmd -d <scratch db> -v ON_ERROR_STOP=1 < fixtures/dashboard/visits-and-receipts.sql
DO $$ BEGIN
  IF current_database() NOT LIKE 'flowmd_verify_tmp_%' THEN
    RAISE EXCEPTION 'refusing to run on database %: it is not a flowmd_verify_tmp_* scratch database', current_database();
  END IF;
END $$;

BEGIN;
-- ---------- visits today: every hour present, mixed types, intake/triage statuses ----------
CREATE TEMP TABLE tv AS SELECT * FROM visits WHERE organization_id='00000000-0000-0000-0000-000000000001' LIMIT 1;
CREATE TEMP TABLE tv_all AS SELECT * FROM tv WHERE false;
INSERT INTO tv_all SELECT tv.* FROM tv CROSS JOIN generate_series(0,23) h CROSS JOIN generate_series(1,2) k;
UPDATE tv_all SET id=gen_random_uuid(), visit_number='FXV-'||substr(md5(random()::text||clock_timestamp()::text),1,12),
  created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + (floor(random()*24)||' hours')::interval + (floor(random()*60)||' minutes')::interval,
  visit_type = (ARRAY['opd','opd','emergency','ipd'])[1+floor(random()*4)::int],
  status = ((ARRAY['checked_in','in_progress','completed','intake_in_progress','intake_complete'])[1+floor(random()*5)::int])::visit_status;
UPDATE tv_all SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' + (n||' hours')::interval + interval '5 minutes'
FROM (SELECT id i, (row_number() OVER ())-1 AS n FROM tv_all) s WHERE tv_all.id=s.i AND s.n < 24;
-- the cloned visit carries an old check-in time and no department: make them realistic, so the average waiting
-- time is not months and the role stations have visits to show. Role scoping matches the department ID (the
-- doctor's queue is the Outpatient department, the ED staff's queue is the Emergency department).
UPDATE tv_all SET check_in_time = created_at,
  department = CASE WHEN visit_type = 'emergency' THEN 'Emergency' WHEN visit_type = 'opd' THEN 'Outpatient' ELSE department END,
  department_id = CASE
    WHEN visit_type = 'emergency' THEN (SELECT id FROM departments WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND name ILIKE 'Emergency%' ORDER BY name LIMIT 1)
    WHEN visit_type = 'opd'       THEN (SELECT id FROM departments WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND name ILIKE 'Outpatient%' ORDER BY name LIMIT 1)
    ELSE department_id END;
INSERT INTO visits SELECT * FROM tv_all;

-- ---------- receipts + lines ----------
CREATE TEMP TABLE ctx AS SELECT id AS visit_id, patient_id FROM visits WHERE organization_id='00000000-0000-0000-0000-000000000001' AND patient_id IS NOT NULL LIMIT 1;
INSERT INTO receipts (id, organization_id, visit_id, patient_id, receipt_number, status, created_at, total_amount)
SELECT x.id, '00000000-0000-0000-0000-000000000001', c.visit_id, c.patient_id, 'FXR-'||x.tag, x.status, x.created, x.total
FROM ctx c, (VALUES
  ('11111111-0000-0000-0000-00000000000a'::uuid,'A','invoiced', now()-interval '3 days', 5000),
  ('11111111-0000-0000-0000-00000000000b'::uuid,'B','draft',    now(),                    1100),
  ('11111111-0000-0000-0000-00000000000c'::uuid,'C','void',     now(),                    9999),
  ('11111111-0000-0000-0000-00000000000d'::uuid,'D','finalized',now(),                    100)
) AS x(id,tag,status,created,total);

INSERT INTO receipt_items (receipt_id, description, category, quantity, unit_price, discount_amount, payer_type, copay_amount, fulfillment_status, rendered_at, source_type) VALUES
 -- A: INVOICED receipt created 3 days ago, services rendered TODAY
 ('11111111-0000-0000-0000-00000000000a','A patient consultation 1000','consultation',1,1000,0,'patient',0,'rendered',now(),'manual'),
 ('11111111-0000-0000-0000-00000000000a','A insurance lab 2000, copay 200','laboratory',1,2000,0,'insurance',200,'rendered',now(),'manual'),
 ('11111111-0000-0000-0000-00000000000a','A waiver general 500','general',1,500,0,'waiver',0,'rendered',now(),'manual'),
 ('11111111-0000-0000-0000-00000000000a','A pending_auth radiology 400','radiology',1,400,0,'pending_auth',0,'rendered',now(),'manual'),
 ('11111111-0000-0000-0000-00000000000a','A patient lab 700, still pending','laboratory',1,700,0,'patient',0,'pending',NULL,'manual'),
 -- B: DRAFT receipt created today; one line rendered 10 days ago, one rendered today
 ('11111111-0000-0000-0000-00000000000b','B patient procedure 300, rendered 10 days ago','procedure',1,300,0,'patient',0,'rendered',now()-interval '10 days','manual'),
 ('11111111-0000-0000-0000-00000000000b','B insurance consultation 800','consultation',1,800,0,'insurance',0,'rendered',now(),'manual'),
 -- C: VOID receipt, must never count
 ('11111111-0000-0000-0000-00000000000c','C patient rendered 9999 on a void receipt','general',1,9999,0,'patient',0,'rendered',now(),'manual'),
 -- D: FINALIZED receipt
 ('11111111-0000-0000-0000-00000000000d','D patient rendered 100','general',1,100,0,'patient',0,'rendered',now(),'manual');
COMMIT;

SELECT 'visits created today' AS what, count(*) FROM visits
WHERE organization_id='00000000-0000-0000-0000-000000000001' AND created_at >= CURRENT_DATE AND created_at < CURRENT_DATE + 1;
