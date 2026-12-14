import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHikeService } from '../../../../src/services/hikeService.js';
import {
  ConflictError,
  NotFoundError,
  UnauthorizedError,
  UnprocessableEntityError,
  ValidationError,
} from '../../../../src/errors/AppError.js';

describe('hikeService - White-Box Tests', () => {
  const user = { id: 7, role: 'hiker' };
  const fixedNow = new Date('2026-12-04T09:00:00.000Z');

  let hikeDao;
  let predefinedHikeDao;
  let tx;
  let db;
  let service;

  beforeEach(() => {
    tx = { query: vi.fn() };
    db = {
      transaction: vi.fn(async (fn) => fn(tx)),
    };
    hikeDao = {
      createHike: vi.fn(),
      findById: vi.fn(),
      findOverlappingActive: vi.fn().mockResolvedValue(null),
      listByHiker: vi.fn().mockResolvedValue([]),
      completeOwnedHike: vi.fn(),
    };
    predefinedHikeDao = {
      listAll: vi.fn().mockResolvedValue([]),
    };
    service = createHikeService({
      hikeDao,
      predefinedHikeDao,
      db,
      timeZone: 'Europe/Rome',
      now: () => fixedNow,
    });
  });

  describe('registerHike', () => {
    const validBody = {
      destination: 'Rifugio Gastaldi',
      departureLocation: 'Balme',
      route: 'Sentiero 215',
      routeDescription: 'Sentiero 215',
      passagePoints: ['Colle della Dieta', 'Pian della Mussa'],
      departureAt: '2027-07-10T08:30',
      expectedReturnAt: '2027-07-10T16:00',
      departureDate: '2027-07-10',
      departureTime: '08:30',
      returnDate: '2027-07-10',
      returnTime: '16:00',
    };

    it('runs overlap check and createHike inside db.transaction with mapped DAO fields', async () => {
      hikeDao.createHike.mockResolvedValueOnce({
        id: 55,
        hikerId: 7,
        destination: 'Rifugio Gastaldi',
        departureLocation: 'Edelweiss Hut',
        routeDescription: 'Sentiero 215',
        passagePoints: ['Colle della Dieta', 'Pian della Mussa'],
        departureAt: '2027-07-10T08:30',
        expectedReturnAt: '2027-07-10T16:00',
        completedAt: '2027-07-10T15:50',
        createdAt: '2026-12-04T09:00:00.000Z',
      });

      const res = await service.registerHike(user, validBody);

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(hikeDao.findOverlappingActive).toHaveBeenCalledWith(
        tx,
        7,
        '2027-07-10T08:30',
        '2027-07-10T16:00'
      );
      expect(hikeDao.createHike).toHaveBeenCalledWith(tx, {
        hikerId: 7,
        destination: 'Rifugio Gastaldi',
        departureLocation: 'Edelweiss Hut',
        route: 'Sentiero 215',
        departureAt: '2027-07-10T08:30',
        expectedReturnAt: '2027-07-10T16:00',
        passagePoints: ['Colle della Dieta', 'Pian della Mussa'],
      });
      expect(res).toEqual({
        id: 55,
        destination: 'Rifugio Gastaldi',
        departureLocation: 'Edelweiss Hut',
        routeDescription: 'Sentiero 215',
        departureDate: '2027-07-10',
        departureTime: '08:30',
        returnDate: '2027-07-10',
        returnTime: '16:00',
        status: 'completed',
        completedAt: '2027-07-10T15:50',
        passages: [{ name: 'Colle della Dieta' }, { name: 'Pian della Mussa' }],
      });
    });

    it('throws HIKE_TOO_LATE before opening a transaction when departure is in the past', async () => {
      await expect(
        service.registerHike(user, {
          ...validBody,
          departureAt: '2026-12-01T08:30',
          expectedReturnAt: '2026-12-01T16:00',
          departureDate: '2026-12-01',
          returnDate: '2026-12-01',
        })
      ).rejects.toBeInstanceOf(UnprocessableEntityError);

      expect(db.transaction).not.toHaveBeenCalled();
      expect(hikeDao.createHike).not.toHaveBeenCalled();
    });

    it('throws HIKE_OVERLAP without calling createHike when findOverlappingActive returns a row', async () => {
      hikeDao.findOverlappingActive.mockResolvedValueOnce({ id: 99 });

      await expect(service.registerHike(user, validBody)).rejects.toBeInstanceOf(ConflictError);
      expect(hikeDao.createHike).not.toHaveBeenCalled();
    });

    it('rejects invalid input before touching clock or transaction', async () => {
      await expect(service.registerHike(user, {})).rejects.toBeInstanceOf(ValidationError);
      expect(db.transaction).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedError when user is missing', async () => {
      await expect(service.registerHike(null, validBody)).rejects.toBeInstanceOf(UnauthorizedError);
    });
  });

  describe('getHike and listMyHikes', () => {
    it('passes parsed positive integer hikeId to hikeDao.findById and checks ownership', async () => {
      hikeDao.findById.mockResolvedValueOnce({
        id: 12,
        hikerId: 7,
        destination: 'Peak',
        departureLocation: null,
        routeDescription: 'Trail',
        passagePoints: null,
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T12:00',
        completedAt: null,
      });

      const found = await service.getHike(user, '12');
      expect(hikeDao.findById).toHaveBeenCalledWith(12);
      expect(found.passages).toEqual([]);
      expect(found.departureLocation).toBeNull();

      hikeDao.findById.mockResolvedValueOnce({
        id: 12,
        hikerId: 999,
        destination: 'Other',
        departureLocation: null,
        routeDescription: 'Trail',
        passagePoints: [],
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T12:00',
        completedAt: null,
      });

      await expect(service.getHike(user, 12)).rejects.toBeInstanceOf(NotFoundError);
      await expect(service.getHike(user, '0')).rejects.toBeInstanceOf(ValidationError);
    });

    it('calls hikeDao.listByHiker with user.id', async () => {
      hikeDao.listByHiker.mockResolvedValueOnce([
        {
          id: 1,
          hikerId: 7,
          destination: 'D1',
          departureLocation: 'L1',
          routeDescription: 'R1',
          passagePoints: ['P1'],
          departureAt: '2027-07-10T08:00',
          expectedReturnAt: '2027-07-10T12:00',
          completedAt: null,
        },
      ]);

      const list = await service.listMyHikes(user);
      expect(hikeDao.listByHiker).toHaveBeenCalledWith(7);
      expect(list).toHaveLength(1);
    });
  });

  describe('listCatalogue', () => {
    it('maps predefinedHikeDao items to catalogue response shape', async () => {
      predefinedHikeDao.listAll.mockResolvedValueOnce([
        {
          id: 3,
          destination: 'Rifugio Daviso',
          departureLocation: 'Pian del Colle',
          route: 'Sentiero 187',
          passagePoints: ['Colle del Lys'],
          estimatedDurationMin: 180,
        },
      ]);

      await expect(service.listCatalogue()).resolves.toEqual([
        {
          id: 3,
          destination: 'Rifugio Daviso',
          departureLocation: 'Edelweiss Hut',
          routeDescription: 'Sentiero 187',
          passages: [{ name: 'Colle del Lys' }],
          estimatedDurationMin: 180,
        },
      ]);
    });
  });

  describe('completeHike', () => {
    const hike = {
      id: 12,
      hikerId: 7,
      destination: 'Peak',
      departureLocation: null,
      routeDescription: 'Trail',
      passagePoints: null,
      departureAt: '2026-12-04T09:00',
      expectedReturnAt: '2026-12-04T12:00',
      completedAt: null,
    };

    it('closes an open hike with one guarded write using the session owner and hut-local now', async () => {
      hikeDao.completeOwnedHike.mockResolvedValueOnce({ ...hike, completedAt: '2026-12-04T10:00' });

      const result = await service.completeHike(user, '12');

      expect(hikeDao.completeOwnedHike).toHaveBeenCalledWith(12, 7, '2026-12-04T10:00');
      expect(hikeDao.findById).not.toHaveBeenCalled();
      expect(result.id).toBe(12);
      expect(result.status).toBe('completed');
      expect(result.completedAt).toBe('2026-12-04T10:00');
    });

    it('returns an already-closed hike unchanged when the guarded write is a no-op', async () => {
      hikeDao.completeOwnedHike.mockResolvedValueOnce(null);
      hikeDao.findById.mockResolvedValueOnce({ ...hike, completedAt: '2026-12-04T09:30' });

      const result = await service.completeHike(user, '12');

      expect(hikeDao.completeOwnedHike).toHaveBeenCalledTimes(1);
      expect(hikeDao.findById).toHaveBeenCalledWith(12);
      expect(result.status).toBe('completed'); // completedAt (09:30) after departureAt (09:00)
      expect(result.completedAt).toBe('2026-12-04T09:30');
    });

    it('returns an already-cancelled hike as cancelled, keeping its first closure time', async () => {
      hikeDao.completeOwnedHike.mockResolvedValueOnce(null);
      hikeDao.findById.mockResolvedValueOnce({ ...hike, completedAt: '2026-12-04T08:15' });

      const result = await service.completeHike(user, '12');

      expect(result.status).toBe('cancelled');
      expect(result.completedAt).toBe('2026-12-04T08:15');
    });

    it('throws HIKE_NOT_CLOSED instead of a 200 when the write skipped an owned open hike', async () => {
      hikeDao.completeOwnedHike.mockResolvedValueOnce(null);
      hikeDao.findById.mockResolvedValueOnce(hike); // owned, completedAt: null

      await expect(service.completeHike(user, '12')).rejects.toMatchObject({
        constructor: ConflictError,
        code: 'HIKE_NOT_CLOSED',
      });
    });

    it('throws NotFoundError for unknown hike', async () => {
      hikeDao.completeOwnedHike.mockResolvedValueOnce(null);
      hikeDao.findById.mockResolvedValueOnce(null);
      await expect(service.completeHike(user, '99')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('throws NotFoundError when the hike belongs to another hiker', async () => {
      hikeDao.completeOwnedHike.mockResolvedValueOnce(null);
      hikeDao.findById.mockResolvedValueOnce({ ...hike, hikerId: 999 });
      await expect(service.completeHike(user, '12')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('throws ValidationError for invalid hikeId', async () => {
      await expect(service.completeHike(user, '0')).rejects.toBeInstanceOf(ValidationError);
      expect(hikeDao.completeOwnedHike).not.toHaveBeenCalled();
      expect(hikeDao.findById).not.toHaveBeenCalled();
    });

    it('throws UnauthorizedError for missing user', async () => {
      await expect(service.completeHike(null, '12')).rejects.toBeInstanceOf(UnauthorizedError);
      expect(hikeDao.completeOwnedHike).not.toHaveBeenCalled();
      expect(hikeDao.findById).not.toHaveBeenCalled();
    });
  });
});