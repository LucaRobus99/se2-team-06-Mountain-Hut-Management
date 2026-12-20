// Isolated browser-test (Cypress) server. Never uses a local database or real
// Mailgun: every start gets a fresh in-memory PostgreSQL with the seed data.
// Started by `npm run e2e` in frontend/; runs on its own port (default 8090)
// so the regular backend on 8080 can keep running.
import express from 'express';
import { createDb } from '../src/db/index.js';

process.env.NODE_ENV = 'test';
process.env.MAILGUN_API_KEY = '';
process.env.API_KEY = '';
process.env.MAILGUN_DOMAIN = '';
process.env.COOKIE_SECURE = 'false';

const port = Number(process.env.E2E_PORT ?? 8090);
const hutTimeZone = process.env.HUT_TIME_ZONE ?? process.env.TZ ?? 'Europe/Rome';
const { createApp } = await import('../src/app.js');
const db = createDb({ memory: true });
await db.ready();

function formatHutLocalMinute(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type) => parts.find((p) => p.type === type)?.value ?? '';
  const hour = get('hour') === '24' ? '00' : get('hour');
  return `${get('year')}-${get('month')}-${get('day')}T${hour}:${get('minute')}`;
}

const app = express();
app.disable('x-powered-by');

// Specs call this first and stop unless it answers, so they never run against a real database.
app.get('/api/e2e', (_req, res) => res.json({ isolated: true }));

// E2E-only hook to insert an already-active or overdue hike (bypasses registerHike's past-departure guard).
app.post('/api/e2e/active-hike', express.json(), async (req, res, next) => {
  try {
    const {
      hikerEmail = 'hiker@hut.test',
      destination = 'E2E Active Ridge',
      route = 'South trail',
      passagePoints = ['Colle'],
      minutesAgo = 60,
      minutesAhead = 120,
    } = req.body ?? {};

    const cleanEmail = String(hikerEmail).trim();
    const cleanDestination = String(destination).trim().slice(0, 100);
    const cleanRoute = String(route).trim();
    const points = Array.isArray(passagePoints)
      ? passagePoints.map((p) => String(p).trim()).filter(Boolean)
      : [];

    if (!cleanDestination || !cleanRoute) {
      return res.status(400).json({ error: 'destination and route are required' });
    }

    const nowMs = Date.now();
    const departureAt = formatHutLocalMinute(new Date(nowMs - Number(minutesAgo) * 60_000), hutTimeZone);
    const expectedReturnAt = formatHutLocalMinute(new Date(nowMs + Number(minutesAhead) * 60_000), hutTimeZone);

    const userRes = await db.query('SELECT id FROM users WHERE email = $1', [cleanEmail]);
    const hikerId = userRes.rows[0]?.id;
    if (!hikerId) return res.status(404).json({ error: 'Hiker not found' });

    const insertRes = await db.query(
      `INSERT INTO hikes (hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at)
       VALUES ($1, $2, 'Edelweiss Hut', $3, $4, $5, $6)
       RETURNING id, hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at, completed_at, created_at`,
      [hikerId, cleanDestination, cleanRoute, points, departureAt, expectedReturnAt]
    );

    res.status(201).json(insertRes.rows[0]);
  } catch (err) {
    next(err);
  }
});

// E2E-only hook to clean up synthetic hikes created by Cypress specs.
app.delete('/api/e2e/hikes', async (_req, res, next) => {
  try {
    const result = await db.query(
      `DELETE FROM hikes WHERE destination LIKE 'E2E %' RETURNING id`
    );
    res.json({ deleted: result.rowCount ?? result.rows.length });
  } catch (err) {
    next(err);
  }
});


app.use(createApp({ db }));

const server = app.listen(port, '127.0.0.1', () =>
  console.log(`E2E: isolated in-memory PostgreSQL on port ${port}`)
);

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => db.close().then(() => process.exit(0))));
}
