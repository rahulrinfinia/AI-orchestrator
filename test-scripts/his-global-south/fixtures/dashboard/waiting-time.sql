-- Waiting-time fixture. SCRATCH DATABASES ONLY (the guard below stops the file anywhere else).
-- Leaves ONLY these visits in the 7-day sample of "Flow Health", so the average waiting time has one exact answer:
--   A  opd, checked in 30 min ago, no encounter yet               -> waits until now            = 30
--   B  opd, completed: encounter 10 min after check-in, visit row last touched 1 h ago (old formula: ~230)   = 10
--   C  opd, encounter created 5 min BEFORE the check-in (clock skew)                            -> 0, never negative
--   D  emergency, checked in 10 h ago                                                           -> not a consultation queue, excluded
--   E  opd, in progress but no encounter, not checked_in                                        -> no start time, excluded
--   F  laboratory, in progress with an encounter                                                -> excluded
--   G  opd, intake_complete checked in 20 min ago, no encounter: still waiting for the doctor -> until now = 20
--   H  tele, checked in 40 min ago, no encounter                                                -> a consultation queue too, until now = 40
-- Expected average = (30 + 10 + 0 + 20 + 40) / 5 = 20   (rounded; the open waits keep growing a minute per minute)
-- Run:  docker exec -i flowmd-postgres psql -U flowmd -d <scratch db> -v ON_ERROR_STOP=1 < fixtures/dashboard/waiting-time.sql
DO $$ BEGIN
  IF current_database() NOT LIKE 'flowmd_verify_tmp_%' THEN
    RAISE EXCEPTION 'refusing to run on database %: it is not a flowmd_verify_tmp_* scratch database', current_database();
  END IF;
END $$;

BEGIN;
-- everything else drops out of the sample: no check-in time, no waiting time
UPDATE visits SET check_in_time = NULL WHERE organization_id = '00000000-0000-0000-0000-000000000001';

CREATE TEMP TABLE wv AS SELECT * FROM visits WHERE organization_id = '00000000-0000-0000-0000-000000000001' LIMIT 1;
CREATE TEMP TABLE wv_all AS SELECT * FROM wv WHERE false;
INSERT INTO wv_all SELECT wv.* FROM wv CROSS JOIN generate_series(1,8) k;
UPDATE wv_all SET id = gen_random_uuid(), visit_number = 'WT-' || substr(md5(random()::text || clock_timestamp()::text), 1, 12);

CREATE TEMP TABLE wcase AS SELECT id, (row_number() OVER ()) AS n FROM wv_all;
UPDATE wv_all v SET
  visit_type = (ARRAY['opd','opd','opd','emergency','opd','laboratory','opd','tele'])[c.n],
  status = ((ARRAY['checked_in','completed','in_progress','checked_in','in_progress','in_progress','intake_complete','checked_in'])[c.n])::visit_status,
  created_at = now() - interval '1 hour' - (c.n || ' minutes')::interval,
  check_in_time = CASE c.n
    WHEN 1 THEN now() - interval '30 minutes'
    WHEN 2 THEN now() - interval '5 hours'
    WHEN 3 THEN now() - interval '3 hours'
    WHEN 4 THEN now() - interval '10 hours'
    WHEN 5 THEN NULL
    WHEN 6 THEN now() - interval '2 hours'
    WHEN 7 THEN now() - interval '20 minutes'
    WHEN 8 THEN now() - interval '40 minutes' END,
  updated_at = CASE c.n WHEN 2 THEN now() - interval '1 hour' ELSE now() END
FROM wcase c WHERE c.id = v.id;
-- case E has no check-in time (a visit that never checked in has no wait), the rest are inside the 7-day window
UPDATE wv_all SET created_at = now() - interval '1 day' WHERE check_in_time IS NULL;
INSERT INTO visits SELECT * FROM wv_all;

CREATE TEMP TABLE we AS SELECT * FROM encounters WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND visit_id IS NOT NULL LIMIT 1;
CREATE TEMP TABLE we_all AS SELECT * FROM we WHERE false;
INSERT INTO we_all SELECT we.* FROM we CROSS JOIN generate_series(1,3) k;
UPDATE we_all SET id = gen_random_uuid();
CREATE TEMP TABLE ecase AS SELECT id, (row_number() OVER ()) AS n FROM we_all;
UPDATE we_all e SET
  visit_id = (SELECT w.id FROM wv_all w JOIN wcase c ON c.id = w.id WHERE c.n = (ARRAY[2,3,6])[x.n]),
  created_at = (SELECT w.check_in_time FROM wv_all w JOIN wcase c ON c.id = w.id WHERE c.n = (ARRAY[2,3,6])[x.n])
               + (ARRAY['10 minutes','-5 minutes','15 minutes'])[x.n]::interval
FROM ecase x WHERE x.id = e.id;
INSERT INTO encounters SELECT * FROM we_all;
COMMIT;

SELECT 'expected average waiting time = 20' AS what;
