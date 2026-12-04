import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHikeDao } from '../../../../src/dao/hikeDao.js';

const sampleDbRow = {
  id: 12,
  hiker_id: 4,
  destination: 'Rifugio Levi Molinari',
  departure_location: 'Malciaussia',
  route: 'Sentiero 215',
  passage_points: ['Colle della Dieta'],
  departure_at: '2027-07-10T08:00',
  expected_return_at: '2027-07-10T16:00',
  completed_at: null,
  created_at: '2026-12-04T09:00:00.000Z',
};

describe('hikeDao - White-Box Tests', () => {
  let db;
  let tx;
  let dao;

  beforeEach(() => {
    db = { query: vi.fn() };
    tx = { query: vi.fn() };
    dao = createHikeDao(db);
  });

  describe('createHike', () => {
    it('inserts with explicit fields and maps snake_case columns to camelCase', async () => {
      db.query.mockResolvedValueOnce({ rows: [sampleDbRow] });

      const result = await dao.createHike({
        hikerId: 4,
        destination: 'Rifugio Levi Molinari',
        departureLocation: 'Malciaussia',
        route: 'Sentiero 215',
        passagePoints: ['Colle della Dieta'],
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T16:00',
      });

      expect(db.query).toHaveBeenCalledTimes(1);
      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain('INSERT INTO hikes AS h');
      expect(sql).toContain('RETURNING');
      expect(params).toEqual([
        4,
        'Rifugio Levi Molinari',
        'Malciaussia',
        'Sentiero 215',
        ['Colle della Dieta'],
        '2027-07-10T08:00',
        '2027-07-10T16:00',
      ]);

      expect(result).toEqual({
        id: 12,
        hikerId: 4,
        destination: 'Rifugio Levi Molinari',
        departureLocation: 'Malciaussia',
        routeDescription: 'Sentiero 215',
        passagePoints: ['Colle della Dieta'],
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T16:00',
        completedAt: null,
        createdAt: '2026-12-04T09:00:00.000Z',
      });
    });

    it('uses default departureLocation (null), passagePoints ([]), and supports transaction executor', async () => {
      tx.query.mockResolvedValueOnce({
        rows: [
          {
            ...sampleDbRow,
            departure_location: null,
            passage_points: null,
          },
        ],
      });

      const result = await dao.createHike(tx, {
        hikerId: 4,
        destination: 'Punta Lunella',
        route: 'Direttissima',
        departureAt: '2027-07-11T07:00',
        expectedReturnAt: '2027-07-11T12:00',
      });

      expect(db.query).not.toHaveBeenCalled();
      expect(tx.query).toHaveBeenCalledTimes(1);
      expect(tx.query.mock.calls[0][1]).toEqual([
        4,
        'Punta Lunella',
        null,
        'Direttissima',
        [],
        '2027-07-11T07:00',
        '2027-07-11T12:00',
      ]);
      expect(result.departureLocation).toBeNull();
      expect(result.passagePoints).toEqual([]);
    });
  });

  describe('findById', () => {
    it('returns mapped row when found or null when missing', async () => {
      db.query.mockResolvedValueOnce({ rows: [sampleDbRow] });
      await expect(dao.findById(12)).resolves.toMatchObject({
        id: 12,
        hikerId: 4,
        routeDescription: 'Sentiero 215',
      });
      expect(db.query.mock.calls[0][1]).toEqual([12]);

      db.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.findById(999)).resolves.toBeNull();
    });

    it('uses transaction executor when passed as first argument', async () => {
      tx.query.mockResolvedValueOnce({ rows: [sampleDbRow] });
      await dao.findById(tx, 12);
      expect(tx.query).toHaveBeenCalledWith(expect.stringContaining('WHERE h.id = $1'), [12]);
      expect(db.query).not.toHaveBeenCalled();
    });
  });

  describe('findOverlappingActive', () => {
    it('queries active non-completed hikes with half-open interval overlap condition', async () => {
      db.query.mockResolvedValueOnce({ rows: [sampleDbRow] });

      const found = await dao.findOverlappingActive(4, '2027-07-10T10:00', '2027-07-10T14:00');
      expect(found?.id).toBe(12);

      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain('h.hiker_id = $1');
      expect(sql).toContain('h.completed_at IS NULL');
      expect(sql).toContain('h.departure_at < $3 AND $2 < h.expected_return_at');
      expect(sql).toContain('ORDER BY h.departure_at, h.id');
      expect(sql).toContain('LIMIT 1');
      expect(params).toEqual([4, '2027-07-10T10:00', '2027-07-10T14:00']);

      tx.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.findOverlappingActive(tx, 4, '2027-07-10T16:00', '2027-07-10T18:00')).resolves.toBeNull();
      expect(tx.query).toHaveBeenCalledTimes(1);
    });
  });

  describe('listByHiker', () => {
    it('returns hikes ordered by departure_at DESC, id DESC', async () => {
      db.query.mockResolvedValueOnce({
        rows: [
          { ...sampleDbRow, id: 20, departure_at: '2027-07-12T08:00' },
          { ...sampleDbRow, id: 12, departure_at: '2027-07-10T08:00' },
        ],
      });

      const list = await dao.listByHiker(4);
      expect(list.map((h) => h.id)).toEqual([20, 12]);
      expect(db.query.mock.calls[0][0]).toContain('ORDER BY h.departure_at DESC, h.id DESC');
      expect(db.query.mock.calls[0][1]).toEqual([4]);
    });
  });
});