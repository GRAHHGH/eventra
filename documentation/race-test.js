// Race test: 12 people register for the LAST seat at the same moment.
process.chdir('C:/dev/eventra');
const pool = require('C:/dev/eventra/config/database');
const Registration = require('C:/dev/eventra/models/registrationModel');

(async () => {
  // Fixture: approved reservation (venue 4, far future) + published event with ONE seat
  const [r] = await pool.query(
    `INSERT INTO reservations (venue_id, requested_by, reviewed_by, start_datetime, end_datetime, status, purpose)
     VALUES (4, 2, 1, '2027-06-01 09:00:00', '2027-06-01 12:00:00', 'approved', 'race test')`);
  const [e] = await pool.query(
    `INSERT INTO events (reservation_id, category_id, created_by, title, capacity, price, registration_deadline, status)
     VALUES (?, 2, 2, 'Race Test (1 seat)', 1, 0, '2027-05-31 09:00:00', 'published')`, [r.insertId]);
  const eventId = e.insertId;

  const users = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15];
  const t0 = Date.now();
  const results = await Promise.allSettled(users.map((u) => Registration.register(u, eventId)));
  const ms = Date.now() - t0;

  const outcome = results.map((x) => (x.status === 'fulfilled' ? x.value : 'ERROR: ' + x.reason.message));
  const count = (s) => outcome.filter((o) => o === s).length;
  const errors = outcome.filter((o) => String(o).startsWith('ERROR'));
  const [[seat]] = await pool.query('SELECT taken, waitlisted, seats_left FROM v_event_details WHERE event_id = ?', [eventId]);

  console.log(`12 simultaneous registrations finished in ${ms} ms`);
  console.log(`  confirmed: ${count('confirmed')}   waitlisted: ${count('waitlisted')}   errors/deadlocks: ${errors.length}`);
  console.log(`  database says: taken=${seat.taken} waitlisted=${seat.waitlisted} seats_left=${seat.seats_left}`);
  if (errors.length) console.log('  ', errors);

  // Cancel the winner and confirm exactly one waitlisted person is promoted (in order)
  const [[win]] = await pool.query("SELECT registration_id, user_id FROM registrations WHERE event_id=? AND status='confirmed'", [eventId]);
  const promoted = await Registration.cancel(win.user_id, win.registration_id);
  const [[after]] = await pool.query('SELECT taken, waitlisted FROM v_event_details WHERE event_id = ?', [eventId]);
  console.log(`After the winner cancels: promoted user ${promoted}; taken=${after.taken}, waitlisted=${after.waitlisted}`);

  const ok = count('confirmed') === 1 && count('waitlisted') === 11 && errors.length === 0
          && seat.taken === 1 && after.taken === 1 && after.waitlisted === 10 && promoted != null;
  console.log(ok ? 'RACE TEST: PASS (never oversold, no deadlocks, waitlist promotion works)' : 'RACE TEST: FAIL');
  await pool.end();
  process.exit(ok ? 0 : 1);
})().catch((err) => { console.error(err); process.exit(1); });
