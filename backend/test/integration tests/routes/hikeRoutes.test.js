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
});