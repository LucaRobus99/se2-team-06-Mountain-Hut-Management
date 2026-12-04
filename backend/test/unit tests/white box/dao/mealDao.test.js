import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMealDao } from '../../../../src/dao/mealDao.js';

describe('mealDao - White-Box Tests', () => {
  let db;
  let tx;
  let dao;

  beforeEach(() => {
    db = { query: vi.fn() };
    tx = { query: vi.fn() };
    dao = createMealDao(db);
  });

  describe('findById', () => {
    it('queries meals by id using default db executor and returns mapped row', async () => {
      const row = { id: 2, mealType: 'lunch' };
      db.query.mockResolvedValue({ rows: [row] });

      await expect(dao.findById(2)).resolves.toEqual(row);

      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain('SELECT id, meal_type AS "mealType" FROM meals WHERE id = $1');
      expect(params).toEqual([2]);
    });

    it('uses transaction executor when passed first and returns null when no row matches', async () => {
      tx.query.mockResolvedValue({ rows: [] });

      await expect(dao.findById(tx, 999)).resolves.toBeNull();
      expect(db.query).not.toHaveBeenCalled();
      expect(tx.query).toHaveBeenCalledWith(
        'SELECT id, meal_type AS "mealType" FROM meals WHERE id = $1',
        [999]
      );
    });
  });

  describe('findByType', () => {
    it('queries meals by meal_type and returns mapped row or null', async () => {
      db.query
        .mockResolvedValueOnce({ rows: [{ id: 4, mealType: 'dinner' }] })
        .mockResolvedValueOnce({ rows: [] });

      await expect(dao.findByType('dinner')).resolves.toEqual({ id: 4, mealType: 'dinner' });
      await expect(dao.findByType('unknown')).resolves.toBeNull();

      expect(db.query).toHaveBeenNthCalledWith(
        1,
        'SELECT id, meal_type AS "mealType" FROM meals WHERE meal_type = $1',
        ['dinner']
      );
      expect(db.query).toHaveBeenNthCalledWith(
        2,
        'SELECT id, meal_type AS "mealType" FROM meals WHERE meal_type = $1',
        ['unknown']
      );
    });

    it('uses transaction executor when passed first in findByType', async () => {
      tx.query.mockResolvedValue({ rows: [{ id: 1, mealType: 'breakfast' }] });

      await expect(dao.findByType(tx, 'breakfast')).resolves.toEqual({
        id: 1,
        mealType: 'breakfast',
      });
      expect(db.query).not.toHaveBeenCalled();
    });
  });
});