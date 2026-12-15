-- OPTIONAL scale fixture for the index / performance tests. SCRATCH DATABASES ONLY (guard below).
-- Multiplies visits, encounters and diagnostic orders to roughly 300k / 290k / 130k rows spread over two years,
-- so the planner prefers the (organization_id, created_at) indexes. Takes about a minute.
-- Run:  docker exec -i flowmd-postgres psql -U flowmd -d <scratch db> -v ON_ERROR_STOP=1 < fixtures/scale/scale-visits-encounters-orders.sql
DO $$ BEGIN
  IF current_database() NOT LIKE 'flowmd_verify_tmp_%' THEN
    RAISE EXCEPTION 'refusing to run on database %: it is not a flowmd_verify_tmp_* scratch database', current_database();
  END IF;
END $$;

BEGIN;
CREATE TEMP TABLE tv AS SELECT v.* FROM visits v CROSS JOIN generate_series(1,3000) g;
UPDATE tv SET id = gen_random_uuid(), visit_number = 'BG-' || substr(md5(random()::text||clock_timestamp()::text),1,16),
  created_at = now() - (random() * interval '730 days'), updated_at = now();
INSERT INTO visits SELECT * FROM tv;
CREATE TEMP TABLE te AS SELECT e.* FROM encounters e CROSS JOIN generate_series(1,3000) g;
UPDATE te SET id = gen_random_uuid(), created_at = now() - (random() * interval '730 days'), updated_at = now();
INSERT INTO encounters SELECT * FROM te;
CREATE TEMP TABLE td AS SELECT d.* FROM diagnostic_orders d CROSS JOIN generate_series(1,3000) g;
UPDATE td SET id = gen_random_uuid(), order_number = 'BG-' || substr(md5(random()::text||clock_timestamp()::text),1,16), created_at = now() - (random() * interval '730 days');
INSERT INTO diagnostic_orders SELECT * FROM td;
COMMIT;
ANALYZE visits; ANALYZE encounters; ANALYZE diagnostic_orders;
SELECT (SELECT count(*) FROM visits) AS visits, (SELECT count(*) FROM encounters) AS encounters, (SELECT count(*) FROM diagnostic_orders) AS diagnostic_orders;
