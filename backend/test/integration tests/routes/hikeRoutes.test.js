import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHikeRouter } from '../../../src/routes/hikeRoutes.js';
import { createTestDb } from '../helpers/dbHelper.js';
import { createHikeDao } from '../../../src/dao/hikeDao.js';
import { createHikeService } from '../../../src/services/hikeService.js';

function createTestApp(hikeService, activeUser) {
  const app = express();
  app.use(express.json());

  const requireAuth = (roles, message) => (req, res, next) => {
    if (!activeUser) return res.status(401).json({ message: 'Unauthorized' });
    if (!roles.includes(activeUser.role)) return res.status(403).json({ message });
    req.user = activeUser;
    next();
  };

  app.use('/api/hikes', createHikeRouter(hikeService, requireAuth));
  app.use((err, _req, res, _next) => {
    const status = err.statusCode ?? err.status ?? 500;
    res.status(status).json({ message: err.message, code: err.code });
  });
  return app;
}

describe('hikeRoutes - Integration Tests', () => {
  let db;
  let hikeService;
  let hikerUser;
  let otherHikerUser;
  let staffUser;

  beforeEach(async () => {
    db = createTestDb();

    const { rows } = await db.query(
      `SELECT id, email, role FROM users WHERE email IN ('hiker@hut.test', 'employee@hut.test') ORDER BY id`
    );
    hikerUser = rows.find((r) => r.role === 'hiker') ?? { id: 1, role: 'hiker' };
    staffUser = rows.find((r) => r.role !== 'hiker') ?? { id: 2, role: 'employee' };
    otherHikerUser = { id: hikerUser.id + 100, role: 'hiker' };

    // Adapter lightweight backed by real DB queries so route + auth + DB flow works end-to-end
    hikeService = {
      async registerHike(user, body) {
        const { destination, departureLocation = null, route, passagePoints = [], departureAt, expectedReturnAt } = body;
        if (!destination || !route || !departureAt || !expectedReturnAt) {
          const err = new Error('Missing required fields');
          err.statusCode = 400;
          throw err;
        }
        const { rows: inserted } = await db.query(
          `INSERT INTO hikes (hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, hiker_id AS "hikerId", destination, departure_location AS "departureLocation",
                     route AS "routeDescription", passage_points AS "passagePoints",
                     departure_at AS "departureAt", expected_return_at AS "expectedReturnAt",
                     completed_at AS "completedAt", created_at AS "createdAt"`,
          [user.id, destination, departureLocation, route, passagePoints, departureAt, expectedReturnAt]
        );
        return inserted[0];
      },
      async listMyHikes(user) {
        const { rows: mine } = await db.query(
          `SELECT id, hiker_id AS "hikerId", destination, departure_location AS "departureLocation",
                  route AS "routeDescription", passage_points AS "passagePoints",
                  departure_at AS "departureAt", expected_return_at AS "expectedReturnAt",
                  completed_at AS "completedAt", created_at AS "createdAt"
           FROM hikes
           WHERE hiker_id = $1
           ORDER BY departure_at DESC, id DESC`,
          [user.id]
        );
        return mine;
      },
      async listCatalogue() {
        return [
          { id: 'alpine-loop', name: 'Alpine Loop' },
        ];
      },
      async getHike(user, idParam) {
        const id = Number(idParam);
        if (!Number.isInteger(id) || id <= 0) {
          const err = new Error('Invalid hike id');
          err.statusCode = 400;
          throw err;
        }
        const { rows: found } = await db.query(
          `SELECT id, hiker_id AS "hikerId", destination, departure_location AS "departureLocation",
                  route AS "routeDescription", passage_points AS "passagePoints",
                  departure_at AS "departureAt", expected_return_at AS "expectedReturnAt",
                  completed_at AS "completedAt", created_at AS "createdAt"
           FROM hikes
           WHERE id = $1 AND hiker_id = $2`,
          [id, user.id]
        );
        if (!found[0]) {
          const err = new Error('Hike not found');
          err.statusCode = 404;
          throw err;
        }
        return found[0];
      },
    };
  });

  afterEach(async () => {
    await db.close();
  });

  it('enforces authentication and hiker-only authorization', async () => {
    const unauthApp = createTestApp(hikeService, null);
    expect((await request(unauthApp).get('/api/hikes')).status).toBe(401);

    const staffApp = createTestApp(hikeService, staffUser);
    expect((await request(staffApp).get('/api/hikes')).status).toBe(403);
    expect((await request(staffApp).get('/api/hikes/catalogue')).status).toBe(403);
  });

  it('creates, lists, and fetches a hiker own hike while returning 404 for another hiker id', async () => {
    const app = createTestApp(hikeService, hikerUser);

    const postRes = await request(app)
      .post('/api/hikes')
      .send({
        destination: 'Rifugio Gastaldi',
        route: 'Sentiero 215',
        passagePoints: ['Pian della Mussa'],
        departureAt: '2027-07-15T07:30',
        expectedReturnAt: '2027-07-15T15:00',
      });

    expect(postRes.status).toBe(201);
    expect(postRes.headers.location).toBe(`/api/hikes/${postRes.body.id}`);
    expect(postRes.body.destination).toBe('Rifugio Gastaldi');

    const listRes = await request(app).get('/api/hikes');
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].id).toBe(postRes.body.id);

    const getRes = await request(app).get(`/api/hikes/${postRes.body.id}`);
    expect(getRes.status).toBe(200);
    expect(getRes.body.id).toBe(postRes.body.id);

    const otherApp = createTestApp(hikeService, otherHikerUser);
    const foreignRes = await request(otherApp).get(`/api/hikes/${postRes.body.id}`);
    expect(foreignRes.status).toBe(404);
  });

  it('serves /catalogue before /:id without treating catalogue as an id', async () => {
    const app = createTestApp(hikeService, hikerUser);
    const res = await request(app).get('/api/hikes/catalogue');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body[0].id).toBe('alpine-loop');
  });

  describe('PATCH /api/hikes/:id/complete (MH-22)', () => {
    // Completion goes through the real service and DAO (guarded UPDATE) with a
    // frozen clock; registration reuses the lightweight adapter above.
    // Hike: 15 Nov 2026, 08:00–15:00 hut time (Europe/Rome = UTC+1 in November).
    const HIKE = {
      destination: 'Rifugio Gastaldi',
      route: 'Sentiero 215',
      passagePoints: ['Pian della Mussa'],
      departureAt: '2026-11-15T08:00',
      expectedReturnAt: '2026-11-15T15:00',
    };
    const BEFORE_DEPARTURE = '2026-11-15T06:30:00.000Z'; // 07:30 hut time
    const AFTER_DEPARTURE = '2026-11-15T13:30:00.000Z'; // 14:30 hut time
    let clockIso;

    /** `fixedIso` pins this app's clock; otherwise it follows `clockIso`. */
    function appFor(user, fixedIso) {
      const real = createHikeService({
        hikeDao: createHikeDao(db),
        predefinedHikeDao: { listAll: async () => [] },
        db,
        timeZone: 'Europe/Rome',
        now: () => new Date(fixedIso ?? clockIso),
      });
      return createTestApp({ ...hikeService, completeHike: real.completeHike }, user);
    }

    async function registerAsHiker() {
      const created = await request(appFor(hikerUser)).post('/api/hikes').send(HIKE);
      expect(created.status).toBe(201);
      return created.body.id;
    }

    async function storedCompletedAt(id) {
      const { rows } = await db.query('SELECT completed_at FROM hikes WHERE id = $1', [id]);
      return rows[0].completed_at;
    }

    beforeEach(() => {
      clockIso = BEFORE_DEPARTURE;
    });

    it('returns 401 anonymous', async () => {
      const res = await request(appFor(null)).patch('/api/hikes/1/complete');
      expect(res.status).toBe(401);
    });

    it('returns 403 for non-hiker', async () => {
      const res = await request(appFor(staffUser)).patch('/api/hikes/1/complete');
      expect(res.status).toBe(403);
    });

    it('cancels a hike when closed before departure, storing the server hut-local time', async () => {
      const id = await registerAsHiker();

      const res = await request(appFor(hikerUser)).patch(`/api/hikes/${id}/complete`).send({});

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, status: 'cancelled', completedAt: '2026-11-15T07:30' });
      expect(await storedCompletedAt(id)).toBe('2026-11-15T07:30');
    });

    it('completes a hike when closed after departure', async () => {
      const id = await registerAsHiker();
      clockIso = AFTER_DEPARTURE;

      const res = await request(appFor(hikerUser)).patch(`/api/hikes/${id}/complete`).send({});

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ id, status: 'completed', completedAt: '2026-11-15T14:30' });
    });

    it('ignores a completion time sent in the body', async () => {
      const id = await registerAsHiker();

      const res = await request(appFor(hikerUser))
        .patch(`/api/hikes/${id}/complete`)
        .send({ completedAt: '2026-11-15T20:00', hikerId: staffUser.id });

      expect(res.body.completedAt).toBe('2026-11-15T07:30');
      const { rows } = await db.query('SELECT hiker_id FROM hikes WHERE id = $1', [id]);
      expect(rows[0].hiker_id).toBe(hikerUser.id);
    });

    it('returns 404 when the hike does not exist', async () => {
      const res = await request(appFor(hikerUser)).patch('/api/hikes/999999/complete');
      expect(res.status).toBe(404);
    });

    it('returns 404 and leaves the hike open when it belongs to another hiker', async () => {
      const id = await registerAsHiker();

      const res = await request(appFor(otherHikerUser)).patch(`/api/hikes/${id}/complete`);

      expect(res.status).toBe(404);
      expect(await storedCompletedAt(id)).toBeNull();
    });

    it('is idempotent: a repeat call later returns the same state and does not rewrite it', async () => {
      const id = await registerAsHiker();

      const first = await request(appFor(hikerUser)).patch(`/api/hikes/${id}/complete`);
      expect(first.status).toBe(200);
      expect(first.body).toMatchObject({ status: 'cancelled', completedAt: '2026-11-15T07:30' });

      clockIso = AFTER_DEPARTURE;
      const second = await request(appFor(hikerUser)).patch(`/api/hikes/${id}/complete`);
      expect(second.status).toBe(200);
      expect(second.body).toEqual(first.body);
      expect(await storedCompletedAt(id)).toBe('2026-11-15T07:30');
    });

    it('lets exactly one of two concurrent requests write the closure', async () => {
      const id = await registerAsHiker();
      // Different clocks (07:30 vs 07:31 hut time): a second write would store
      // a different value, so a double write cannot pass unnoticed.
      const early = appFor(hikerUser, '2026-11-15T06:30:00.000Z');
      const late = appFor(hikerUser, '2026-11-15T06:31:00.000Z');

      const [a, b] = await Promise.all([
        request(early).patch(`/api/hikes/${id}/complete`),
        request(late).patch(`/api/hikes/${id}/complete`),
      ]);

      expect([a.status, b.status]).toEqual([200, 200]);
      expect(['2026-11-15T07:30', '2026-11-15T07:31']).toContain(a.body.completedAt);
      expect(b.body.completedAt).toBe(a.body.completedAt);
      expect(await storedCompletedAt(id)).toBe(a.body.completedAt);
    });
  });
});
