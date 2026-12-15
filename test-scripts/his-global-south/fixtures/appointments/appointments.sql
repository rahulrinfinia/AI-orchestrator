-- Appointment fixtures for the notification tests. SCRATCH DATABASES ONLY: the guard below stops the file anywhere else.
-- Replaces ALL appointments of the scratch database with five test appointments:
--   Flow Health (KE, database time zone Asia/Dubai):
--     F1  in 24 hours, with a site and a provider, patient has e-mail
--     F2  in 1 hour, no site, patient has e-mail                      -> letterhead falls back to the organisation name
--     F5  in 24 hours, patient with neither e-mail nor phone          -> skipped by the reminder
--   St. Jude Metropolitan Hospital (KE, time zone Africa/Nairobi):
--     S1  in 24 hours, with a site and a provider
--     S2  in 1 hour, no site                                          -> letterhead falls back to the organisation name
-- Run:  docker exec -i flowmd-postgres psql -U flowmd -d <scratch db> -v ON_ERROR_STOP=1 < fixtures/appointments/appointments.sql
DO $$ BEGIN
  IF current_database() NOT LIKE 'flowmd_verify_tmp_%' THEN
    RAISE EXCEPTION 'refusing to run on database %: it is not a flowmd_verify_tmp_* scratch database', current_database();
  END IF;
END $$;

BEGIN;
UPDATE patients SET email = lower(first_name)||'.'||substr(id::text,1,6)||'@example.test', phone = NULL
WHERE organization_id='00000000-0000-0000-0000-000000000002';
DELETE FROM appointments;
INSERT INTO appointments (organization_id, patient_id, facility_id, provider_id, scheduled_start, appointment_type, status)
SELECT o.org, o.pid, o.fid, o.prov, now() + o."off", 'office_visit', 'scheduled' FROM (
  SELECT '00000000-0000-0000-0000-000000000001'::uuid org,
         (SELECT id FROM patients WHERE organization_id='00000000-0000-0000-0000-000000000001' AND email<>'' ORDER BY id LIMIT 1 OFFSET 0) pid,
         (SELECT id FROM facilities WHERE organization_id='00000000-0000-0000-0000-000000000001' LIMIT 1) fid,
         (SELECT id FROM profiles WHERE organization_id='00000000-0000-0000-0000-000000000001' ORDER BY id LIMIT 1) prov, interval '24 hours' "off"
  UNION ALL SELECT '00000000-0000-0000-0000-000000000001', (SELECT id FROM patients WHERE organization_id='00000000-0000-0000-0000-000000000001' AND email<>'' ORDER BY id LIMIT 1 OFFSET 1), NULL, NULL, interval '1 hour'
  UNION ALL SELECT '00000000-0000-0000-0000-000000000002', (SELECT id FROM patients WHERE organization_id='00000000-0000-0000-0000-000000000002' ORDER BY id LIMIT 1 OFFSET 0), (SELECT id FROM facilities WHERE organization_id='00000000-0000-0000-0000-000000000002' LIMIT 1), (SELECT id FROM profiles WHERE organization_id='00000000-0000-0000-0000-000000000002' ORDER BY id LIMIT 1), interval '24 hours'
  UNION ALL SELECT '00000000-0000-0000-0000-000000000002', (SELECT id FROM patients WHERE organization_id='00000000-0000-0000-0000-000000000002' ORDER BY id LIMIT 1 OFFSET 1), NULL, NULL, interval '1 hour'
  UNION ALL SELECT '00000000-0000-0000-0000-000000000001', (SELECT id FROM patients WHERE organization_id='00000000-0000-0000-0000-000000000001' AND (email IS NULL OR email='') AND (phone IS NULL OR phone='') ORDER BY id LIMIT 1), NULL, NULL, interval '24 hours'
) o;
COMMIT;

SELECT o.name AS organisation, a.facility_id IS NOT NULL AS has_site, a.provider_id IS NOT NULL AS has_provider,
       (p.email IS NOT NULL AND p.email <> '') AS patient_has_email, to_char(a.scheduled_start - now(), 'HH24:MI') AS starts_in
FROM appointments a JOIN patients p ON p.id = a.patient_id JOIN organizations o ON o.id = a.organization_id ORDER BY 1, 5;
