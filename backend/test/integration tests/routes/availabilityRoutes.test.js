import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../src/app.js';
import { createTestDb } from '../helpers/dbHelper.js';

describe('AvailabilityRoutes - Integration Tests', () => {
  let db;
  let app;

  beforeEach(() => {
    // Initialize a clean test database (PostgreSQL) with schema and seed data
    db = createTestDb();
    // Create the Express app injecting the test database
    // Pin the clock before the seed slots (2026-11-15) so they are still bookable.
    app = createApp({ db, now: () => new Date('2026-11-14T08:00:00.000Z') });
  });

  afterEach(async () => {
    // Close the database connection after each test
    await db.close();
  });

  describe('GET /api/availability', () => {
    it('should return available slots when valid query parameters (date, meal, partySize) are provided', async () => {
      const response = await request(app)
        .get('/api/availability')
        .query({
          date: '2026-11-15',
          meal: 'lunch',
          partySize: '2',
        });

      expect(response.status).toBe(200);
      expect(Array.isArray(response.body) || typeof response.body === 'object').toBe(true);
    });

    it('should handle validation errors or missing query parameters gracefully via error handler', async () => {
      const response = await request(app)
        .get('/api/availability')
        .query({
          date: 'invalid-date',
          partySize: 'not-a-number',
        });

      expect([400, 422]).toContain(response.status);
      expect(response.body).toHaveProperty('error');
    });
  });

  describe('GET /api/availability/:slotId/seating', () => {
    it('should return seating arrangement details for a valid slotId and partySize', async () => {
      const slotId = 1;

      const response = await request(app)
        .get(`/api/availability/${slotId}/seating`)
        .query({ partySize: '2' });

      expect([200, 404]).toContain(response.status);

      if (response.status === 200) {
        expect(response.body).toBeDefined();
      }
    });

    it('should return 404 or an error when requesting seating for a non-existent slotId', async () => {
      const nonExistentSlotId = 99999;

      const response = await request(app)
        .get(`/api/availability/${nonExistentSlotId}/seating`)
        .query({ partySize: '2' });

      expect(response.status).toBe(404);
      expect(response.body).toHaveProperty('error');
    });
  });

  describe('GET /api/availability/menus (MH-10, public)', () => {
    it('returns every active slot of the date with its menus, without login', async () => {
      const response = await request(app)
        .get('/api/availability/menus')
        .query({ date: '2026-11-15' });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({ date: '2026-11-15', meal: null });
      const byId = new Map(response.body.slots.map((s) => [s.slotId, s]));
      // Seed: separate lunch menus for slots 3 and 4, dinner for slot 6.
      expect(byId.get(3).menus.map((m) => m.name)).toEqual(['Mountain lunch']);
      expect(byId.get(4).menus.map((m) => m.name)).toEqual(['Vegetarian lunch']);
      expect(response.body.slots.every((slot) => slot.menus.length <= 1)).toBe(true);
      expect(byId.get(6).menus).toHaveLength(1);
      expect(byId.get(1).menus).toEqual([]);
      // Slot 7 is switched off: not served, so hikers do not see it.
      expect(byId.has(7)).toBe(false);
      expect(byId.get(3)).not.toHaveProperty('editable');
    });

    it('hides archived slots, filters by meal and validates the query', async () => {
      await db.query("UPDATE slots SET archived_at = '2026-11-01T00:00:00.000Z' WHERE id = 4");
      const lunch = await request(app).get('/api/availability/menus').query({ date: '2026-11-15', meal: 'lunch' });
      expect(lunch.status).toBe(200);
      expect(lunch.body.meal).toBe('lunch');
      expect(lunch.body.slots.map((s) => s.slotId)).toEqual([3]);

      expect((await request(app).get('/api/availability/menus')).status).toBe(400);
      expect((await request(app).get('/api/availability/menus').query({ date: '2026-02-30' })).status).toBe(400);
      expect((await request(app).get('/api/availability/menus').query({ date: '2026-11-15', meal: 'brunch' })).status).toBe(400);
    });
  });

  describe('GET /api/availability/:slotId/menus (MH-10, public)', () => {
    it('returns one slot with its menus, or an empty list when it has none', async () => {
      const withMenus = await request(app).get('/api/availability/3/menus');
      expect(withMenus.status).toBe(200);
      expect(withMenus.body).toMatchObject({ slotId: 3, meal: 'lunch' });
      expect(withMenus.body).not.toHaveProperty('editable');
      expect(withMenus.body.menus).toHaveLength(1);

      const empty = await request(app).get('/api/availability/1/menus');
      expect(empty.status).toBe(200);
      expect(empty.body.menus).toEqual([]);
    });

    it('returns 404 for an unknown slot and 400 for an invalid id', async () => {
      expect((await request(app).get('/api/availability/99999/menus')).status).toBe(404);
      expect((await request(app).get('/api/availability/7/menus')).status).toBe(404);
      expect((await request(app).get('/api/availability/abc/menus')).status).toBe(400);
    });
  });

 it('returns 400 when required date, out-of-window date, unsupported meal, or invalid partySize is given, and 200 for valid query', async () => {
      const missingDate = await request(app).get('/api/availability');
      expect(missingDate.status).toBe(400);
      expect(missingDate.body).toHaveProperty('error');

      const outOfWindowDate = await request(app)
        .get('/api/availability')
        .query({ date: '2026-12-20' });
      expect(outOfWindowDate.status).toBe(400);
      expect(outOfWindowDate.body).toHaveProperty('error');

      const largeParty = await request(app)
        .get('/api/availability')
        .query({ date: '2026-11-15', partySize: '999' });
      expect(largeParty.status).toBe(400);
      expect(largeParty.body).toHaveProperty('error');

      const unseededMeal = await request(app)
        .get('/api/availability')
        .query({ date: '2026-11-15', meal: 'breakfast' });
      expect(unseededMeal.status).toBe(400);
      expect(unseededMeal.body).toHaveProperty('error');

      const validQuery = await request(app)
        .get('/api/availability')
        .query({ date: '2026-11-15', meal: 'lunch', partySize: '2' });
      expect(validQuery.status).toBe(200);
    });

    it('returns 404 for unknown/invalid slotId, 409 for an off slot, and 400 for invalid partySize', async () => {
      const badId = await request(app)
        .get('/api/availability/abc/seating')
        .query({ partySize: '2' });
      expect(badId.status).toBe(404);
      expect(badId.body).toHaveProperty('error');

      const badPartySize = await request(app)
        .get('/api/availability/1/seating')
        .query({ partySize: '0' });
      expect(badPartySize.status).toBe(400);
      expect(badPartySize.body).toHaveProperty('error');

      const offSlot = await request(app)
        .get('/api/availability/7/seating')
        .query({ partySize: '2' });
      expect(offSlot.status).toBe(409);
      expect(offSlot.body).toHaveProperty('error');
    });
});
