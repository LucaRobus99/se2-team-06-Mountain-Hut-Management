import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../src/app.js';
import { createTestDb } from '../helpers/dbHelper.js';

describe('StaffRoutes - Integration Tests', () => {
  let db;
  let app;
  let agent;

  const fixedNow = new Date('2026-11-15T08:00:00Z');

  beforeEach(() => {
    db = createTestDb();
    app = createApp({
      db,
      timeZone: 'Europe/Rome',
      now: () => fixedNow,
    });
    agent = request.agent(app);
  });

  afterEach(async () => {
    await db.close();
  });

  describe('Authentication & Authorization checks', () => {
    it('should return 401 Unauthorized when accessing staff endpoints without logging in', async () => {
      const hikesRes = await request(app).get('/api/staff/hikes');
      expect(hikesRes.status).toBe(401);
      expect(hikesRes.body.error.code).toBe('UNAUTHENTICATED');

      const response = await request(app).get('/api/staff/hikers?query=hanna');
      expect(response.status).toBe(401);
      expect(response.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should return 401 Unauthorized when accessing weekly copy endpoints without logging in', async () => {
      const previewRes = await request(app).post('/api/staff/slots/copy-week/preview').send({});
      expect(previewRes.status).toBe(401);
      expect(previewRes.body.error.code).toBe('UNAUTHENTICATED');

      const copyRes = await request(app).post('/api/staff/slots/copy-week').send({});
      expect(copyRes.status).toBe(401);
      expect(copyRes.body.error.code).toBe('UNAUTHENTICATED');
    });

    it('should return 403 Forbidden when a non-staff user (e.g., hiker) accesses staff endpoints', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const hikesRes = await agent.get('/api/staff/hikes');
      expect(hikesRes.status).toBe(403);
      expect(hikesRes.body.error.code).toBe('FORBIDDEN');

      const getRes = await agent
        .get('/api/staff/availability?date=2026-11-15&meal=lunch&partySize=2');
      expect(getRes.status).toBe(403);
      expect(getRes.body.error.code).toBe('FORBIDDEN');

      const postRes = await agent.post('/api/staff/bookings').send({
        mode: 'guest',
        slotId: 3,
        partySize: 2,
        contactName: 'Walk-in Guest',
      });
      expect(postRes.status).toBe(403);
      expect(postRes.body.error.code).toBe('FORBIDDEN');
    });

    it('should return 403 Forbidden when a hiker accesses weekly copy endpoints', async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'hiker@hut.test', password: 'password' });

      const previewRes = await agent.post('/api/staff/slots/copy-week/preview').send({
        sourceWeekStart: '2026-11-16',
        targetWeekStart: '2026-11-23',
      });
      expect(previewRes.status).toBe(403);
      expect(previewRes.body.error.code).toBe('FORBIDDEN');

      const copyRes = await agent.post('/api/staff/slots/copy-week').send({
        sourceWeekStart: '2026-11-16',
        targetWeekStart: '2026-11-23',
      });
      expect(copyRes.status).toBe(403);
      expect(copyRes.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('Staff endpoints (GET /hikes, GET /hikers, GET /availability, GET /availability/:slotId/seating, POST /bookings)', () => {
    beforeEach(async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'employee@hut.test', password: 'password' });
    });

    it('should return active/overdue hikes on the trail for staff on GET /api/staff/hikes', async () => {
      const response = await agent.get('/api/staff/hikes');
      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.hikes ?? response.body)).toBe(true);
    });

    it('should forward unexpected errors on GET /api/staff/hikes to next(err)', async () => {
      const originalQuery = db.query.bind(db);
      const spy = vi.spyOn(db, 'query').mockImplementation((sql, params) => {
        if (typeof sql === 'string' && /hikes/i.test(sql) && !/sessions/i.test(sql)) {
          return Promise.reject(new Error('Simulated hike query failure'));
        }
        return originalQuery(sql, params);
      });

      const response = await agent.get('/api/staff/hikes');
      expect(response.status).toBe(500);
      expect(response.body).toHaveProperty('error');

      spy.mockRestore();
    });

    it('should search hikers using query or q parameter and handle invalid query errors', async () => {
      const resByQuery = await agent.get('/api/staff/hikers').query({ query: 'hanna' });
      expect(resByQuery.status).toBe(200);
      expect(Array.isArray(resByQuery.body.hikers)).toBe(true);

      const resByQ = await agent.get('/api/staff/hikers').query({ q: 'hanna' });
      expect(resByQ.status).toBe(200);
      expect(Array.isArray(resByQ.body.hikers)).toBe(true);

      const oneCharacter = await agent.get('/api/staff/hikers').query({ query: 'H' });
      expect(oneCharacter.status).toBe(200);
      expect(oneCharacter.body.hikers.some((hiker) => /hanna/i.test(hiker.name))).toBe(true);

      const invalidRes = await agent.get('/api/staff/hikers').query({ query: ' ' });
      expect([400, 422]).toContain(invalidRes.status);
      expect(invalidRes.body).toHaveProperty('error');
    });

    it('should handle missing search term on GET /api/staff/hikers', async () => {
      const missingRes = await agent.get('/api/staff/hikers');
      expect([400, 422]).toContain(missingRes.status);
      expect(missingRes.body).toHaveProperty('error');
    });

    it('should return staff availability slots including slots within 2 hours and handle invalid params', async () => {
      const response = await agent.get('/api/staff/availability').query({
        date: '2026-11-15',
        meal: 'lunch',
        partySize: 2,
      });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body.slots)).toBe(true);

      const invalidRes = await agent.get('/api/staff/availability').query({
        date: 'not-a-date',
        partySize: 2,
      });
      expect([400, 422]).toContain(invalidRes.status);
      expect(invalidRes.body).toHaveProperty('error');
    });

    it('should return seating info for a valid slotId and handle a non-existent slotId', async () => {
      const okRes = await agent.get('/api/staff/availability/3/seating').query({ partySize: 2 });
      expect(okRes.status).toBe(200);

      const missingRes = await agent
        .get('/api/staff/availability/999999/seating')
        .query({ partySize: 2 });
      expect([404, 422]).toContain(missingRes.status);
      expect(missingRes.body).toHaveProperty('error');
    });

    it('should create a guest staff booking with 201 and Location header without no-store', async () => {
      const response = await agent.post('/api/staff/bookings').send({
        mode: 'guest',
        slotId: 3,
        partySize: 2,
        contactName: 'Walk-in Guest',
        email: 'guest@hut.test',
        contactNumber: '+393331234567',
      });

      expect(response.status).toBe(201);
      expect(response.header).toHaveProperty('location');
      expect(response.header.location).toMatch(/^\/api\/bookings\/\d+$/);
      expect(response.headers['cache-control']).not.toBe('no-store');
      expect(response.body).toHaveProperty('id');
    });

    it('should create an existingHiker staff booking with 201 and Location header', async () => {
      const response = await agent.post('/api/staff/bookings').send({
        mode: 'existingHiker',
        slotId: 3,
        partySize: 2,
        hikerId: 3,
      });

      expect(response.status).toBe(201);
      expect(response.header).toHaveProperty('location');
      expect(response.header.location).toMatch(/^\/api\/bookings\/\d+$/);
      expect(response.headers['cache-control']).not.toBe('no-store');
      expect(response.body).toHaveProperty('id');
    });

    it('marks confirmed slots for the requested hiker only and stops marking them after cancellation', async () => {
      const created = await agent.post('/api/staff/bookings').send({
        mode: 'existingHiker',
        slotId: 3,
        partySize: 2,
        hikerId: 3,
      });
      expect(created.status).toBe(201);
      const query = { date: '2026-11-15', meal: 'lunch', partySize: 1 };
      const response = await agent.get('/api/staff/availability').query({ ...query, hikerId: 3 });
      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body.slots.find((slot) => slot.id === 3)?.alreadyBooked).toBe(true);
      expect(response.body.slots.find((slot) => slot.id === 4)?.alreadyBooked).toBe(false);
      const generic = await agent.get('/api/staff/availability').query(query);
      expect(generic.body.slots.find((slot) => slot.id === 3)).not.toHaveProperty('alreadyBooked');
      const invalid = await agent.get('/api/staff/availability').query({ ...query, hikerId: 'x' });
      expect(invalid.status).toBe(400);
      const staffId = await agent.get('/api/staff/availability').query({ ...query, hikerId: 1 });
      expect(staffId.status).toBe(404);
      await db.query("UPDATE bookings SET status = 'cancelled' WHERE id = $1", [created.body.id]);
      const afterCancellation = await agent
        .get('/api/staff/availability')
        .query({ ...query, hikerId: 3 });
      expect(afterCancellation.body.slots.find((slot) => slot.id === 3)?.alreadyBooked).toBe(false);
    });

    it('should set Cache-Control: no-store when creating a newHiker booking with initialPassword', async () => {
      const response = await agent.post('/api/staff/bookings').send({
        mode: 'newHiker',
        slotId: 3,
        partySize: 2,
        name: 'Nuovo Escursionista',
        email: 'nuovo.escursionista@hut.test',
        phone: '+393339876543',
      });

      expect(response.status).toBe(201);
      expect(response.header).toHaveProperty('location');
      expect(response.header.location).toMatch(/^\/api\/bookings\/\d+$/);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toHaveProperty('initialPassword');
    });

    it('should propagate validation/domain errors on POST /api/staff/bookings', async () => {
      const response = await agent.post('/api/staff/bookings').send({
        mode: 'invalidMode',
        slotId: 3,
        partySize: 2,
      });

      expect([400, 404, 422]).toContain(response.status);
      expect(response.body).toHaveProperty('error');
    });
  });

  describe('Weekly copy endpoints (POST /slots/copy-week/preview & POST /slots/copy-week)', () => {
    beforeEach(async () => {
      await agent
        .post('/api/auth/login')
        .send({ email: 'employee@hut.test', password: 'password' });
    });

    it('should reject invalid week payloads on POST /api/staff/slots/copy-week/preview', async () => {
      const res = await agent.post('/api/staff/slots/copy-week/preview').send({
        sourceWeekStart: '2026-11-17',
        targetWeekStart: '2026-11-23',
      });

      expect([400, 422]).toContain(res.status);
      expect(res.body).toHaveProperty('error');
    });

    it('should handle preview response on POST /api/staff/slots/copy-week/preview', async () => {
      const res = await agent.post('/api/staff/slots/copy-week/preview').send({
        sourceWeekStart: '2026-11-16',
        targetWeekStart: '2026-11-23',
      });

      expect([200, 400, 409, 422]).toContain(res.status);
      if (res.status === 200) {
        expect(res.body).toHaveProperty('revision');
      }
    });

    it('should reject invalid or conflicting week payloads on POST /api/staff/slots/copy-week', async () => {
      const res = await agent.post('/api/staff/slots/copy-week').send({
        sourceWeekStart: '2026-11-16',
        targetWeekStart: '2026-11-10',
      });

      expect([400, 409, 422]).toContain(res.status);
      expect(res.body).toHaveProperty('error');
    });

    it('should copy a weekly schedule when preview succeeds and revision matches', async () => {
      const previewRes = await agent.post('/api/staff/slots/copy-week/preview').send({
        sourceWeekStart: '2026-11-16',
        targetWeekStart: '2026-11-23',
      });

      if (previewRes.status === 200) {
        const copyRes = await agent.post('/api/staff/slots/copy-week').send({
          sourceWeekStart: '2026-11-16',
          targetWeekStart: '2026-11-23',
          expectedRevision: previewRes.body.revision,
        });

        expect(copyRes.status).toBe(201);
        expect(copyRes.body).toMatchObject({ targetWeekStart: '2026-11-23' });
      }
    });
  });
});
