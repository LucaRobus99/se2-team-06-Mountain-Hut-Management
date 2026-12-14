import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createHikeDao } from '../../../src/dao/hikeDao.js';
import { createTestDb } from '../helpers/dbHelper.js';

describe('hikeDao - Integration Tests', () => {
  let db;
  let dao;
  let hikerAId;
  let hikerBId;

  beforeEach(async () => {
    db = createTestDb();
    dao = createHikeDao(db);

    const { rows } = await db.query(
      `SELECT id, email FROM users WHERE email IN ('hiker@hut.test', 'employee@hut.test') ORDER BY id`
    );
    hikerAId = rows[0]?.id ?? 1;
    hikerBId = rows[1]?.id ?? 2;
  });

  afterEach(async () => {
    await db.close();
  });

  it('creates a hike with defaults and retrieves it by id', async () => {
    const created = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Rifugio Gastaldi',
      route: 'Vallone di Sea',
      departureAt: '2027-08-01T07:30',
      expectedReturnAt: '2027-08-01T15:30',
    });

    expect(created).toMatchObject({
      id: expect.any(Number),
      hikerId: hikerAId,
      destination: 'Rifugio Gastaldi',
      departureLocation: null,
      routeDescription: 'Vallone di Sea',
      passagePoints: [],
      departureAt: '2027-08-01T07:30',
      expectedReturnAt: '2027-08-01T15:30',
      completedAt: null,
    });
    expect(created.createdAt).toBeTruthy();

    const fetched = await dao.findById(created.id);
    expect(fetched).toEqual(created);
    await expect(dao.findById(999999)).resolves.toBeNull();
  });

  it('detects overlapping active hikes on [departureAt, expectedReturnAt) while ignoring touching and completed hikes', async () => {
    const active = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Rifugio Vaccarone',
      departureLocation: 'Usseglio',
      route: 'Sentiero 221',
      passagePoints: ['Alpe Bessanetto'],
      departureAt: '2027-08-10T08:00',
      expectedReturnAt: '2027-08-10T12:00',
    });

    // Touching end -> start ([12:00, 16:00)) does not overlap
    await expect(
      dao.findOverlappingActive(hikerAId, '2027-08-10T12:00', '2027-08-10T16:00')
    ).resolves.toBeNull();

    // Touching end <- start ([06:00, 08:00)) does not overlap
    await expect(
      dao.findOverlappingActive(hikerAId, '2027-08-10T06:00', '2027-08-10T08:00')
    ).resolves.toBeNull();

    // Partial overlap ([11:00, 14:00)) matches active hike
    const overlapping = await dao.findOverlappingActive(hikerAId, '2027-08-10T11:00', '2027-08-10T14:00');
    expect(overlapping?.id).toBe(active.id);

    // Different hiker does not conflict
    await expect(
      dao.findOverlappingActive(hikerBId, '2027-08-10T09:00', '2027-08-10T11:00')
    ).resolves.toBeNull();

    // Completed hike is ignored by findOverlappingActive
    await db.query(
      `UPDATE hikes SET completed_at = '2027-08-10T11:30' WHERE id = $1`,
      [active.id]
    );
    await expect(
      dao.findOverlappingActive(hikerAId, '2027-08-10T09:00', '2027-08-10T11:00')
    ).resolves.toBeNull();
  });

  it('lists hikes for a single hiker ordered by departureAt DESC and id DESC', async () => {
    const first = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Dest A',
      route: 'Route A',
      departureAt: '2027-09-01T08:00',
      expectedReturnAt: '2027-09-01T14:00',
    });
    const second = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Dest B',
      route: 'Route B',
      departureAt: '2027-09-03T08:00',
      expectedReturnAt: '2027-09-03T14:00',
    });
    const thirdSameDay = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Dest C',
      route: 'Route C',
      departureAt: '2027-09-03T08:00',
      expectedReturnAt: '2027-09-03T16:00',
    });
    await dao.createHike({
      hikerId: hikerBId,
      destination: 'Other Hiker Dest',
      route: 'Route X',
      departureAt: '2027-09-05T08:00',
      expectedReturnAt: '2027-09-05T14:00',
    });

    const list = await dao.listByHiker(hikerAId);
    expect(list.map((h) => h.id)).toEqual([thirdSameDay.id, second.id, first.id]);
    expect(list.every((h) => h.hikerId === hikerAId)).toBe(true);
  });

  it('throws TypeError in listActiveForStaff when nowLocal is missing or malformed', async () => {
    await expect(dao.listActiveForStaff()).rejects.toThrow(TypeError);
    await expect(dao.listActiveForStaff(null)).rejects.toThrow(TypeError);
    await expect(dao.listActiveForStaff(new Date('2027-08-15T10:00:00Z'))).rejects.toThrow(TypeError);
    await expect(dao.listActiveForStaff('2027-08-15')).rejects.toThrow(TypeError);
    await expect(dao.listActiveForStaff('2027-08-15T10:00:00')).rejects.toThrow(TypeError);
  });

  it('lists active and overdue hikes for staff with hiker contact info ordered by expectedReturnAt ASC, id ASC', async () => {
    await db.query(
      `UPDATE users SET name = 'Mario Rossi', phone = '+39 333 1112222', emergency_contact = 'Anna +39 333 9998888' WHERE id = $1`,
      [hikerAId]
    );
    await db.query(
      `UPDATE users SET name = 'Luca Bianchi', phone = NULL, emergency_contact = NULL WHERE id = $1`,
      [hikerBId]
    );

    // Overdue hike (expectedReturnAt < nowLocal) -> must be first
    const overdue = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Overdue Peak',
      departureLocation: 'Pian della Mussa',
      route: 'Alta Via',
      passagePoints: ['Colle'],
      departureAt: '2027-08-15T06:00',
      expectedReturnAt: '2027-08-15T09:30',
    });

    // Active hike 1 (same expectedReturnAt as active2, lower id -> comes before active2)
    const active1 = await dao.createHike({
      hikerId: hikerBId,
      destination: 'Active Peak 1',
      route: 'Trail 1',
      departureAt: '2027-08-15T08:00',
      expectedReturnAt: '2027-08-15T14:00',
    });

    // Active hike 2 starting exactly at nowLocal (departureAt === nowLocal)
    const active2 = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Active Peak 2',
      route: 'Trail 2',
      departureAt: '2027-08-15T10:00',
      expectedReturnAt: '2027-08-15T14:00',
    });

    // Future hike (departureAt > nowLocal) -> excluded
    await dao.createHike({
      hikerId: hikerAId,
      destination: 'Future Peak',
      route: 'Trail 3',
      departureAt: '2027-08-15T10:01',
      expectedReturnAt: '2027-08-15T16:00',
    });

    // Completed hike -> excluded
    const completed = await dao.createHike({
      hikerId: hikerAId,
      destination: 'Completed Peak',
      route: 'Trail 4',
      departureAt: '2027-08-15T05:00',
      expectedReturnAt: '2027-08-15T09:00',
    });
    await db.query(
      `UPDATE hikes SET completed_at = '2027-08-15T08:45' WHERE id = $1`,
      [completed.id]
    );

    const staffRows = await dao.listActiveForStaff('2027-08-15T10:00');
    expect(staffRows.map((r) => r.id)).toEqual([overdue.id, active1.id, active2.id]);

    expect(staffRows[0]).toMatchObject({
      id: overdue.id,
      destination: 'Overdue Peak',
      hikerName: 'Mario Rossi',
      hikerEmail: 'employee@hut.test',
      hikerPhone: '+39 333 1112222',
      emergencyContact: 'Anna +39 333 9998888',
    });
    expect(staffRows[0]).not.toHaveProperty('password_hash');
    expect(staffRows[0]).not.toHaveProperty('passwordHash');

    expect(staffRows[1]).toMatchObject({
      id: active1.id,
      destination: 'Active Peak 1',
      hikerName: 'Luca Bianchi',
      hikerEmail: 'hiker@hut.test',
      hikerPhone: null,
      emergencyContact: null,
    });
  });

  it('works inside an explicit db transaction', async () => {
    await db.transaction(async (tx) => {
      const created = await dao.createHike(tx, {
        hikerId: hikerAId,
        destination: 'Tx Peak',
        route: 'Tx Trail',
        departureAt: '2027-10-01T08:00',
        expectedReturnAt: '2027-10-01T12:00',
      });
      const found = await dao.findById(tx, created.id);
      expect(found?.destination).toBe('Tx Peak');

      const staffActive = await dao.listActiveForStaff(tx, '2027-10-01T09:00');
      expect(staffActive.some((h) => h.id === created.id)).toBe(true);
    });

    const list = await dao.listByHiker(hikerAId);
    expect(list.some((h) => h.destination === 'Tx Peak')).toBe(true);
  });

  describe('completeOwnedHike (MH-22)', () => {
    let hike;

    beforeEach(async () => {
      hike = await dao.createHike({
        hikerId: hikerAId,
        destination: 'Rifugio Gastaldi',
        departureLocation: 'Edelweiss Hut',
        route: 'Sentiero 215',
        passagePoints: ['Pian della Mussa'],
        departureAt: '2027-08-10T08:00',
        expectedReturnAt: '2027-08-10T15:00',
      });
    });

    it('closes an open owned hike, writing only completed_at', async () => {
      const closed = await dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T14:30');

      expect(closed).toEqual({ ...hike, completedAt: '2027-08-10T14:30' });
      await expect(dao.findById(hike.id)).resolves.toEqual(closed);
    });

    it('stores a closure before departure as given (projects to cancelled)', async () => {
      const closed = await dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T07:00');
      expect(closed.completedAt).toBe('2027-08-10T07:00');
    });

    it('is one-time: a second call returns null and keeps the first closure time', async () => {
      await dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T07:00');

      await expect(dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T14:30')).resolves.toBeNull();
      expect((await dao.findById(hike.id)).completedAt).toBe('2027-08-10T07:00');
    });

    it('never closes another user\'s hike', async () => {
      await expect(dao.completeOwnedHike(hike.id, hikerBId, '2027-08-10T14:30')).resolves.toBeNull();
      expect((await dao.findById(hike.id)).completedAt).toBeNull();
    });

    it('returns null for a missing hike', async () => {
      await expect(dao.completeOwnedHike(999_999, hikerAId, '2027-08-10T14:30')).resolves.toBeNull();
    });

    // PGlite has one connection and queues queries, so these calls run back to
    // back: this proves the completed_at IS NULL guard, not the Postgres
    // READ COMMITTED re-check under real concurrency.
    it('lets only the first of two back-to-back calls win', async () => {
      const results = await Promise.all([
        dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T14:30'),
        dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T14:31'),
      ]);

      const winners = results.filter(Boolean);
      expect(winners).toHaveLength(1);
      expect((await dao.findById(hike.id)).completedAt).toBe(winners[0].completedAt);
    });

    it('works inside an explicit db transaction', async () => {
      const closed = await db.transaction((tx) => dao.completeOwnedHike(tx, hike.id, hikerAId, '2027-08-10T14:30'));
      expect(closed.completedAt).toBe('2027-08-10T14:30');
    });

    it('removes the hike from the staff active list and from overlap checks', async () => {
      expect((await dao.listActiveForStaff('2027-08-10T12:00')).map((h) => h.id)).toContain(hike.id);

      await dao.completeOwnedHike(hike.id, hikerAId, '2027-08-10T12:00');

      expect((await dao.listActiveForStaff('2027-08-10T12:00')).map((h) => h.id)).not.toContain(hike.id);
      await expect(
        dao.findOverlappingActive(hikerAId, '2027-08-10T09:00', '2027-08-10T11:00')
      ).resolves.toBeNull();
    });
  });
});
