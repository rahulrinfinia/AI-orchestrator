// Runs the appointment reminder tick and the booking confirmation for every appointment of a SCRATCH database,
// with the notification transport swapped for one that only records, so nothing is sent. Writes what would
// have been sent to a JSON file.
//   BACKEND_DIR=<.../his-global-south/backend> DATABASE_URL=<scratch db url> node <backend>/node_modules/tsx/dist/cli.mjs notification-capture.mts out.json
// (use run-notification-capture.sh in this folder, it sets all of that)
import fs from 'node:fs';

const BACKEND = process.env.BACKEND_DIR;
if (!BACKEND) throw new Error('BACKEND_DIR is required');
const SRC = `${BACKEND}/src`;

const { setNotificationTransportForTests } = await import(`${SRC}/modules/notifications/transport/inProcess.transport.ts`);
const { runAppointmentReminderTick } = await import(`${SRC}/modules/notifications/scheduler/appointmentReminder.service.ts`);
const { publishAppointmentConfirmed } = await import(`${SRC}/modules/notifications/publisher/publishAppointmentConfirmed.ts`);
const { db, pool } = await import(`${SRC}/db/client.ts`);
const { sql } = await import(`${BACKEND}/node_modules/drizzle-orm/index.js`);

// Safety: this script empties notification_deliveries, so it only runs on a scratch database.
const current = ((await db.execute(sql`SELECT current_database() AS name`)).rows[0] as { name: string }).name;
if (!current.startsWith('flowmd_verify_tmp_')) {
  console.error(`refusing to run on database "${current}": it is not a flowmd_verify_tmp_* scratch database`);
  await pool.end();
  process.exit(1);
}

const captured: any[] = [];
setNotificationTransportForTests({ publish: async (message: any) => { captured.push(message); } });
await db.execute(sql`DELETE FROM notification_deliveries`);

const tick = await runAppointmentReminderTick();
const appointments = (await db.execute(sql`SELECT id FROM appointments ORDER BY id`)).rows as Array<{ id: string }>;
for (const appointment of appointments) await publishAppointmentConfirmed(appointment.id);

const pick = (m: any) => ({
  template: m.templateId,
  correlationId: m.correlationId,
  org: m.organizationId,
  channels: m.channels,
  recipients: m.recipients,
  payload: m.payload,
  idempotencyKey: m.idempotencyKey,
});
const result = {
  tick,
  messages: captured.map(pick).sort((a, b) => (a.template + a.idempotencyKey).localeCompare(b.template + b.idempotencyKey)),
};
fs.writeFileSync(process.argv[2], JSON.stringify(result, null, 1));
console.log('tick', JSON.stringify(tick), '| messages', result.messages.length);
await pool.end();
