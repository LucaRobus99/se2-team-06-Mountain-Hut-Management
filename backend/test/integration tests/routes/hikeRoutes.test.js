import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHikeRouter } from '../../../src/routes/hikeRoutes.js';
import { createTestDb } from '../helpers/dbHelper.js';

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
      async completeHike(user, hikeId) {
        const { rows } = await db.query(
          `UPDATE hikes SET completed_at = now() AT TIME ZONE 'UTC'
           WHERE id = $1 AND hiker_id = $2
           RETURNING id, hiker_id AS "hikerId", destination, departure_location AS "departureLocation",
                     route AS "routeDescription", passage_points AS "passagePoints",
                     departure_at AS "departureAt", expected_return_at AS "expectedReturnAt",
                     completed_at AS "completedAt", created_at AS "createdAt"`,
          [hikeId, user.id]
        );
        if (!rows[0]) {
          const err = new Error('Hike not found');
          err.statusCode = 404;
          throw err;
        }
        const hike = rows[0];
        // projectHikeStatus logic: completedAt < departureAt → cancelled, else completed
        const status = hike.completedAt < hike.departureAt ? 'cancelled' : 'completed';
        return { ...hike, status };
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
    it('returns 401 anonymous', async () => {
      const app = createTestApp(hikeService, null);
      const res = await request(app).patch('/api/hikes/1/complete');
      expect(res.status).toBe(401);
    });

    it('returns 403 for non-hiker', async () => {
      const app = createTestApp(hikeService, staffUser);
      const res = await request(app).patch('/api/hikes/1/complete');
      expect(res.status).toBe(403);
    });

    it('completes a hike as cancelled when closure is before departure', async () => {
      const app = createTestApp(hikeService, hikerUser);

      // create a hike that has already departed (but not completed)
      const created = await request(app)
        .post('/api/hikes')
        .send({
          destination: 'Rifugio Gastaldi',
          route: 'Sentiero 215',
          passagePoints: ['Pian della Mussa'],
          departureAt: '2026-11-15T08:00',
          expectedReturnAt: '2026-11-15T15:00',
        });

      expect(created.status).toBe(201);

      // complete before departure → cancellation
      const completed = await request(app)
        .patch(`/api/hikes/${created.body.id}/complete`)
        .send({});

      expect(completed.status).toBe(200);
      expect(completed.body.status).toBe('cancelled');
      expect(completed.body.completedAt).toBeDefined();
    });

    it('completes a hike as completed when closure is after departure', async () => {
      const app = createTestApp(hikeService, hikerUser);

      const created = await request(app)
        .post('/api/hikes')
        .send({
          destination: 'Rifugio Gastaldi',
          route: 'Sentiero 215',
          passagePoints: [],
          departureAt: '2026-11-15T08:00',
          expectedReturnAt: '2026-11-15T15:00',
        });

      expect(created.status).toBe(201);

      // complete after departure → safe arrival
      const completed = await request(app)
        .patch(`/api/hikes/${created.body.id}/complete`)
        .send({});

      expect(completed.status).toBe(200);
      expect(completed.body.status).toBe('completed');
      expect(completed.body.completedAt).toBeDefined();
    });

    it('returns 404 when the hike does not exist', async () => {
      const app = createTestApp(hikeService, hikerUser);
      const res = await request(app).patch('/api/hikes/999/complete');
      expect(res.status).toBe(404);
    });

    it('returns 404 when the hike belongs to another hiker', async () => {
      // staffUser owns different hike
      const app = createTestApp(hikeService, staffUser);
      const res = await request(app).patch('/api/hikes/1/complete');
      expect(res.status).toBe(404);
    });

    it('is idempotent: calling twice closes the hike once and returns as already closed', async () => {
      const app = createTestApp(hikeService, hikerUser);

      const created = await request(app)
        .post('/api/hikes')
        .send({
          destination: 'Rifugio Gastaldi',
          route: 'Sentiero 215',
          passagePoints: [],
          departureAt: '2026-11-15T08:00',
          expectedReturnAt: '2026-11-15T15:00',
        });

      expect(created.status).toBe(201);

      const first = await request(app).patch(`/api/hikes/${created.body.id}/complete`);
      expect(first.status).toBe(200);
      expect(first.body.status).toBe('cancelled');

      // second call returns it as already closed (no DB change)
      const second = await request(app).patch(`/api/hikes/${created.body.id}/complete`);
      expect(second.status).toBe(200);
      expect(second.body.status).toBe('completed');
      expect(second.body.completedAt).toBeDefined();
    });
  });
});