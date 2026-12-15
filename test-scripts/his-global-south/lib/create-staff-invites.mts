// Creates staff invites with KNOWN tokens in a SCRATCH database, so the invite pages can be opened by hand.
// (The real invite link is e-mailed and redacted in the stored message, so a tester cannot get it otherwise.)
// Run through create-staff-invites.sh, which sets the environment the backend needs.
const BACKEND = process.env.BACKEND_DIR;
if (!BACKEND) throw new Error('BACKEND_DIR is required');
const SRC = `${BACKEND}/src`;
const { pool } = await import(`${SRC}/db/client.ts`);
const { hashHospitalInviteToken } = await import(`${SRC}/modules/platform/org/invite.service.ts`);

const current = (await pool.query('SELECT current_database() AS name')).rows[0].name as string;
if (!current.startsWith('flowmd_verify_tmp_')) {
  console.error(`refusing to run on "${current}": not a flowmd_verify_tmp_* scratch database`);
  await pool.end();
  process.exit(2);
}

const FLOW_HEALTH = '00000000-0000-0000-0000-000000000001';
const ST_JUDE = '00000000-0000-0000-0000-000000000002';
const invites = [
  { token: 'valid-nurse-invite-0123456789', org: FLOW_HEALTH, email: 'nia.nurse@example.test', first: 'Nia', last: 'Nurse', role: 'nurse', hours: 72, note: 'valid link of a new nurse' },
  { token: 'expired-invite-0123456789', org: FLOW_HEALTH, email: 'old.invite@example.test', first: 'Old', last: 'Invite', role: 'nurse', hours: -1, note: 'expired link' },
  { token: 'existing-member-invite-0123456789', org: FLOW_HEALTH, email: 'opd.nurse@flowmd.dev', first: 'Opd', last: 'Nurse', role: 'nurse', hours: 72, note: 'invite for an e-mail that already has an account: accepting it must be refused (409 "User already exists. Use another email.")' },
  { token: 'st-jude-invite-0123456789', org: ST_JUDE, email: 'new.stjude@example.test', first: 'Sam', last: 'Judge', role: 'nurse', hours: 72, note: 'valid link at St. Jude (use it to test a suspended hospital)' },
];
await pool.query(`DELETE FROM staff_invites WHERE email = ANY($1)`, [invites.map((i) => i.email)]);
for (const i of invites) {
  await pool.query(
    `INSERT INTO staff_invites (organization_id, email, first_name, last_name, role, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + ($7 || ' hours')::interval)`,
    [i.org, i.email, i.first, i.last, i.role, hashHospitalInviteToken(i.token), String(i.hours)],
  );
  console.log(`http://localhost:8080/auth/staff-invite?token=${i.token}   <- ${i.note}`);
}
await pool.end();
