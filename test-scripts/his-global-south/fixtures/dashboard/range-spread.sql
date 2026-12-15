-- Spreads the dates of existing rows over the last 45 days (some inside today, the week, the month, some older), so that
-- every dashboard range holds a DIFFERENT number of encounters, orders, payments, claim drafts, pre-authorizations and
-- patients. Without it the demo data is old and "today / week / month" would all be 0 (and 0 = 0 proves nothing).
-- SCRATCH DATABASES ONLY. Does not touch receipts (the revenue fixtures depend on them) or visits created today.
DO $$ BEGIN
  IF current_database() NOT LIKE 'flowmd_verify_tmp_%' THEN
    RAISE EXCEPTION 'refusing to run on database %: it is not a flowmd_verify_tmp_* scratch database', current_database();
  END IF;
END $$;
BEGIN;
SELECT setseed(0.42);
UPDATE encounters       SET created_at = now() - (random() * 45 || ' days')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001';
UPDATE diagnostic_orders SET created_at = now() - (random() * 45 || ' days')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001';
UPDATE payments         SET created_at = now() - (random() * 45 || ' days')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001';
UPDATE claim_drafts     SET created_at = now() - (random() * 45 || ' days')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001';
UPDATE pre_authorizations SET created_at = now() - (random() * 45 || ' days')::interval, updated_at = now() - (random() * 45 || ' days')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001';
UPDATE patients         SET created_at = now() - (random() * 45 || ' days')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001';
UPDATE visits           SET created_at = now() - (random() * 45 || ' days')::interval
  WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND created_at < date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '1 day';
-- and about one row in five happens "today" (UTC day), at any hour, so the UTC day and a local day hold different rows
UPDATE encounters        SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '12 hours' + (random() * 36 || ' hours')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND random() < 0.2;
UPDATE diagnostic_orders SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '12 hours' + (random() * 36 || ' hours')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND random() < 0.2;
UPDATE payments          SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '12 hours' + (random() * 36 || ' hours')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND random() < 0.2;
UPDATE claim_drafts      SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '12 hours' + (random() * 36 || ' hours')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND random() < 0.2;
UPDATE patients          SET created_at = date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC' - interval '12 hours' + (random() * 36 || ' hours')::interval WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND random() < 0.2;
-- a visit is checked in when it is created (the cloned demo rows carry a check-in time from months ago, which would make
-- every wait "35 days"); the visit date moved above, so move the check-in with it
UPDATE visits SET check_in_time = created_at
  WHERE organization_id = '00000000-0000-0000-0000-000000000001' AND check_in_time IS NOT NULL AND check_in_time < created_at - interval '1 day';
COMMIT;
SELECT 'encounters today/week/month/all' AS what,
  count(*) FILTER (WHERE created_at >= current_date), count(*) FILTER (WHERE created_at >= current_date - 7), count(*) FILTER (WHERE created_at >= current_date - 30), count(*) FROM encounters;
