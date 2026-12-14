import { describe, it, expect, beforeEach, vi } from 'vitest';
import { createHikeService } from '../../../../src/services/hikeService.js';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  ValidationError,
} from '../../../../src/errors/AppError.js';

function createFakeHikeEnv(currentIso = '2026-12-04T09:00:00.000Z') {
  const hikes = new Map();
  let nextId = 1;

  const predefinedItems = [
    {
      id: 'pre-1',
      destination: 'Rifugio Levi Molinari',
      departureLocation: 'Malciaussia',
      route: 'Sentiero 215',
      passagePoints: ['Colle della Dieta'],
      estimatedDurationMin: 240,
    },
  ];

  const hikeDao = {
    async createHike(_tx, row) {
      const created = {
        id: nextId++,
        hikerId: row.hikerId,
        destination: row.destination,
        departureLocation: row.departureLocation ?? null,
        routeDescription: row.route,
        passagePoints: row.passagePoints ?? [],
        departureAt: row.departureAt,
        expectedReturnAt: row.expectedReturnAt,
        completedAt: null,
        createdAt: '2026-12-04T09:00:00.000Z',
      };
      hikes.set(created.id, created);
      return created;
    },
    async findById(_txOrId, maybeId) {
      const id = maybeId ?? _txOrId;
      return hikes.get(id) ?? null;
    },
    async findOverlappingActive(_tx, hikerId, departureAt, expectedReturnAt) {
      for (const h of hikes.values()) {
        if (h.hikerId !== hikerId || h.completedAt !== null) continue;
        if (h.departureAt < expectedReturnAt && departureAt < h.expectedReturnAt) {
          return h;
        }
      }
      return null;
    },
    async completeOwnedHike(hikeId, hikerId, completedAt) {
      const h = hikes.get(hikeId);
      if (!h || h.hikerId !== hikerId || h.completedAt !== null) return null;
      h.completedAt = completedAt;
      return h;
    },
    async listByHiker(hikerId) {
      return [...hikes.values()]
        .filter((h) => h.hikerId === hikerId)
        .sort((a, b) => b.departureAt.localeCompare(a.departureAt) || b.id - a.id);
    },
    async listActiveForStaff(nowLocal) {
      return [...hikes.values()].filter(
        (h) => h.completedAt === null && h.departureAt <= nowLocal
      );
    },
  };

  const predefinedHikeDao = {
    async listAll() {
      return predefinedItems;
    },
  };

  const db = {
    transaction: async (fn) => fn({}),
  };

  const service = createHikeService({
    hikeDao,
    predefinedHikeDao,
    db,
    timeZone: 'Europe/Rome',
    now: () => new Date(currentIso),
  });

  return { service, hikes, hikeDao };
}

function makeHikePayload(overrides = {}) {
  return {
    destination: 'Rifugio Gastaldi',
    departureLocation: 'Balme',
    route: 'Sentiero 215',
    routeDescription: 'Sentiero 215',
    passagePoints: ['Pian della Mussa'],
    departureAt: '2027-07-01T08:00',
    expectedReturnAt: '2027-07-01T14:00',
    departureDate: '2027-07-01',
    departureTime: '08:00',
    returnDate: '2027-07-01',
    returnTime: '14:00',
    ...overrides,
  };
}

describe('hikeService - Black-Box Tests', () => {
  const hikerA = { id: 10, role: 'hiker' };
  const hikerB = { id: 20, role: 'hiker' };
  const staffUser = { id: 1, role: 'staff' };
  let service;
  let hikes;
  let hikeDao;

  beforeEach(() => {
    ({ service, hikes, hikeDao } = createFakeHikeEnv());
  });

  it('requires an authenticated user across hike operations', async () => {
    await expect(service.registerHike(null, {})).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service.listMyHikes(undefined)).rejects.toMatchObject({ code: 'UNAUTHENTICATED' });
    await expect(service.getHike({}, 1)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service.completeHike(null, 1)).rejects.toBeInstanceOf(UnauthorizedError);
    await expect(service.listActiveForStaff(null)).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it('uses the hut as departure when the client omits the location', async () => {
    const payload = makeHikePayload();
    delete payload.departureLocation;
    const saved = await service.registerHike(hikerA, payload);
    expect(saved.departureLocation).toBe('Edelweiss Hut');
    await expect(service.getHike(hikerA, saved.id)).resolves.toMatchObject({ departureLocation: 'Edelweiss Hut' });
  });

  it('normalizes null departureLocation and omits unreadable status while logging warning', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    hikes.set(50, {
      id: 50,
      hikerId: hikerA.id,
      destination: 'Corrupted Clock Peak',
      departureLocation: null,
      routeDescription: 'Sentiero 999',
      passagePoints: [],
      departureAt: 'not-a-timestamp',
      expectedReturnAt: 'also-invalid',
      completedAt: null,
    });

    const item = await service.getHike(hikerA, 50);
    expect(item.departureLocation).toBeNull();
    expect(item.status).toBeUndefined();
    expect('status' in item).toBe(true);
    expect(JSON.stringify(item)).not.toContain('"status"');
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[hikeStatus] hike #50:'),
      expect.objectContaining({ departureAt: 'not-a-timestamp' })
    );

    warnSpy.mockRestore();
  });

  it('registers a planned hike, formats response fields, and lists hikes newest first', async () => {
    const first = await service.registerHike(hikerA, makeHikePayload());

    expect(first).toEqual({
      id: first.id,
      destination: 'Rifugio Gastaldi',
      departureLocation: 'Edelweiss Hut',
      routeDescription: 'Sentiero 215',
      departureDate: '2027-07-01',
      departureTime: '08:00',
      returnDate: '2027-07-01',
      returnTime: '14:00',
      status: 'planned',
      completedAt: null,
      passages: [{ name: 'Pian della Mussa' }],
    });

    const second = await service.registerHike(
      hikerA,
      makeHikePayload({
        destination: 'Rifugio Vaccarone',
        departureAt: '2027-07-05T07:30',
        expectedReturnAt: '2027-07-05T13:30',
        departureDate: '2027-07-05',
        departureTime: '07:30',
        returnDate: '2027-07-05',
        returnTime: '13:30',
      })
    );

    const mine = await service.listMyHikes(hikerA);
    expect(mine.map((h) => h.id)).toEqual([second.id, first.id]);
  });

  it('rejects past departures and overlapping hikes for the same hiker', async () => {
    await expect(
      service.registerHike(
        hikerA,
        makeHikePayload({
          destination: 'Past Peak',
          departureAt: '2026-11-01T08:00',
          expectedReturnAt: '2026-11-01T12:00',
          departureDate: '2026-11-01',
          returnDate: '2026-11-01',
        })
      )
    ).rejects.toMatchObject({ code: 'HIKE_TOO_LATE' });

    await service.registerHike(
      hikerA,
      makeHikePayload({
        destination: 'Morning Hike',
        departureAt: '2027-08-10T08:00',
        expectedReturnAt: '2027-08-10T12:00',
        departureDate: '2027-08-10',
        departureTime: '08:00',
        returnDate: '2027-08-10',
        returnTime: '12:00',
      })
    );

    await expect(
      service.registerHike(
        hikerA,
        makeHikePayload({
          destination: 'Overlapping Hike',
          departureAt: '2027-08-10T10:00',
          expectedReturnAt: '2027-08-10T14:00',
          departureDate: '2027-08-10',
          departureTime: '10:00',
          returnDate: '2027-08-10',
          returnTime: '14:00',
        })
      )
    ).rejects.toMatchObject({ code: 'HIKE_OVERLAP' });

    await expect(
      service.registerHike(
        hikerB,
        makeHikePayload({
          destination: 'Other Hiker Hike',
          departureAt: '2027-08-10T10:00',
          expectedReturnAt: '2027-08-10T14:00',
          departureDate: '2027-08-10',
          departureTime: '10:00',
          returnDate: '2027-08-10',
          returnTime: '14:00',
        })
      )
    ).resolves.toMatchObject({ destination: 'Other Hiker Hike' });
  });

  it('returns NotFoundError for missing or foreign hikes, validates id, and serves catalogue', async () => {
    const created = await service.registerHike(
      hikerA,
      makeHikePayload({
        destination: 'Private Hike',
        departureAt: '2027-09-01T08:00',
        expectedReturnAt: '2027-09-01T12:00',
        departureDate: '2027-09-01',
        returnDate: '2027-09-01',
      })
    );

    await expect(service.getHike(hikerA, created.id)).resolves.toMatchObject({ id: created.id });
    await expect(service.getHike(hikerB, created.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.getHike(hikerA, 99999)).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.getHike(hikerA, 'invalid-id')).rejects.toBeInstanceOf(ValidationError);

    const catalogue = await service.listCatalogue();
    expect(catalogue).toEqual([
      {
        id: 'pre-1',
        destination: 'Rifugio Levi Molinari',
        departureLocation: 'Edelweiss Hut',
        routeDescription: 'Sentiero 215',
        passages: [{ name: 'Colle della Dieta' }],
        estimatedDurationMin: 240,
      },
    ]);
  });

  it('cancels an open hike once (MH-22), returns same state on repeat, and rejects unclosed guard mismatch', async () => {
    const saved = await service.registerHike(hikerA, makeHikePayload());

    const first = await service.completeHike(hikerA, String(saved.id));
    expect(first).toMatchObject({ id: saved.id, status: 'cancelled', completedAt: '2026-12-04T10:00' });

    const again = await service.completeHike(hikerA, String(saved.id));
    expect(again).toEqual(first);
    await expect(service.getHike(hikerA, saved.id)).resolves.toMatchObject({ completedAt: '2026-12-04T10:00' });

    await expect(service.completeHike(hikerA, 'invalid-id')).rejects.toBeInstanceOf(ValidationError);

    const openHike = await service.registerHike(
      hikerA,
      makeHikePayload({
        destination: 'Guard Test Peak',
        departureAt: '2027-10-01T08:00',
        expectedReturnAt: '2027-10-01T12:00',
        departureDate: '2027-10-01',
        returnDate: '2027-10-01',
      })
    );
    hikeDao.completeOwnedHike = async () => null;
    await expect(service.completeHike(hikerA, openHike.id)).rejects.toBeInstanceOf(ConflictError);
  });

  it('never closes another hiker\'s hike and reads it as not found', async () => {
    const saved = await service.registerHike(hikerA, makeHikePayload());

    await expect(service.completeHike(hikerB, String(saved.id))).rejects.toBeInstanceOf(NotFoundError);
    await expect(service.getHike(hikerA, saved.id)).resolves.toMatchObject({ status: 'planned', completedAt: null });
  });

  it('lists active/overdue hikes on the trail for staff and skips unreadable or non-on-trail rows', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    hikes.set(1, {
      id: 1,
      hikerId: hikerA.id,
      destination: 'Cima attiva',
      departureLocation: 'Edelweiss Hut',
      routeDescription: 'Sentiero 101',
      passagePoints: ['Passo Nord'],
      departureAt: '2026-12-04T07:00',
      expectedReturnAt: '2026-12-04T15:00',
      completedAt: null,
      hikerName: 'Mario Rossi',
      hikerPhone: '+393331234567',
      emergencyContact: 'Anna Rossi (+393339876543)',
    });
    hikes.set(2, {
      id: 2,
      hikerId: hikerB.id,
      destination: 'Riga illeggibile',
      departureLocation: null,
      routeDescription: 'Sentiero 102',
      passagePoints: [],
      departureAt: '2026-12-04T06:00',
      expectedReturnAt: 'bad-end',
      completedAt: null,
      hikerName: 'Luigi Verdi',
    });

    const list = await service.listActiveForStaff(staffUser);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      id: 1,
      destination: 'Cima attiva',
      status: 'active',
      hikerName: 'Mario Rossi',
      hikerPhone: '+393331234567',
      emergencyContact: 'Anna Rossi (+393339876543)',
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[activeHikes] hike #2:'),
      expect.objectContaining({ departureAt: '2026-12-04T06:00', expectedReturnAt: 'bad-end' })
    );

    warnSpy.mockRestore();
  });
});