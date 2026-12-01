import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMenuDao } from '../../../../src/dao/menuDao.js';
import { createSlotMenuDao } from '../../../../src/dao/slotMenuDao.js';
import { createMealDao } from '../../../../src/dao/mealDao.js';

/**
 * White-box checks of executor routing and of the SQL choices that matter for
 * MH-10 (row locking, archived filter, positions). Behaviour against a real
 * database is covered by the integration tests.
 */
describe('menu DAOs - White-Box Tests', () => {
  let db;
  let tx;

  beforeEach(() => {
    db = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) };
    tx = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) };
  });

  describe('menuDao', () => {
    it('uses the transaction executor when it is passed first', async () => {
      const dao = createMenuDao(db);
      tx.query
        .mockResolvedValueOnce({ rows: [{ id: 4 }] })
        .mockResolvedValueOnce({ rows: [{ id: 4, name: 'A' }] });
      await expect(dao.createMenu(tx, { mealId: 2, name: 'A', content: 'x' })).resolves.toEqual({ id: 4, name: 'A' });
      expect(db.query).not.toHaveBeenCalled();
      expect(tx.query.mock.calls[0][1]).toEqual([2, 'A', 'x']);
    });

    it('returns null when an update matched no row, without re-reading', async () => {
      const dao = createMenuDao(db);
      await expect(dao.updateMenu(9, { name: 'a', content: 'b' })).resolves.toBeNull();
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it('reports whether a delete removed a row', async () => {
      const dao = createMenuDao(db);
      db.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      await expect(dao.deleteMenu(3)).resolves.toBe(true);
      await expect(dao.deleteMenu(3)).resolves.toBe(false);
    });
  });

  describe('slotMenuDao', () => {
    it('locks the slot row only when asked and always skips archived slots', async () => {
      const dao = createSlotMenuDao(db);
      await dao.findActiveSlot(5);
      expect(db.query.mock.calls[0][0]).toContain('archived_at IS NULL');
      expect(db.query.mock.calls[0][0]).not.toContain('FOR UPDATE');

      await dao.findActiveSlot(tx, 5, { forUpdate: true });
      expect(tx.query.mock.calls[0][0]).toContain('FOR UPDATE OF s');
    });

    it('adds the meal filter only when a meal is given', async () => {
      const dao = createSlotMenuDao(db);
      await dao.listActiveSlotsByDate('2027-06-12', null);
      await dao.listActiveSlotsByDate('2027-06-12', 'lunch');
      expect(db.query.mock.calls[0][1]).toEqual(['2027-06-12']);
      expect(db.query.mock.calls[1][0]).toContain('m.meal_type = $2');
      expect(db.query.mock.calls[1][1]).toEqual(['2027-06-12', 'lunch']);
    });

    it('skips the query for an empty id list and appends new copies after existing ones', async () => {
      const dao = createSlotMenuDao(db);
      await expect(dao.listBySlotIds([])).resolves.toEqual([]);
      expect(db.query).not.toHaveBeenCalled();

      db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
      await dao.create(5, { name: 'A', content: 'x' });
      expect(db.query.mock.calls[0][0]).toContain('COALESCE(MAX(position) + 1, 0)');
      expect(db.query.mock.calls[0][1]).toEqual([5, null, 'A', 'x']);
    });
  });

  describe('slotMenuDao.findWithMeal', () => {
    it('joins the slot meal and returns null when the menu does not exist', async () => {
      const dao = createSlotMenuDao(db);
      await expect(dao.findWithMeal(tx, 4)).resolves.toBeNull();
      expect(tx.query.mock.calls[0][0]).toContain('JOIN slots s ON s.id = sm.slot_id');
      expect(tx.query.mock.calls[0][1]).toEqual([4]);
    });
  });

  describe('mealDao', () => {
    it('returns null when no meal matches', async () => {
      const dao = createMealDao(db);
      await expect(dao.findById(9)).resolves.toBeNull();
      await expect(dao.findByType(tx, 'brunch')).resolves.toBeNull();
      expect(tx.query).toHaveBeenCalledTimes(1);
    });
  });

  it('queries findById, findByMealAndName, listByMeal, listAll, and hasConflictingSlotName with expected SQL and params', async () => {
      const dao = createMenuDao(db);

      db.query.mockResolvedValueOnce({ rows: [{ id: 2, mealId: 2, meal: 'lunch', name: 'A', content: 'x', updatedAt: '2026-12-01T00:00:00.000Z' }] });
      await expect(dao.findById(2)).resolves.toMatchObject({ id: 2, name: 'A' });
      expect(db.query.mock.calls[0][1]).toEqual([2]);

      db.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.findByMealAndName(2, '  Lunch  ')).resolves.toBeNull();
      expect(db.query.mock.calls[1][0]).toContain('lower(btrim(m.name)) = lower(btrim($2))');
      expect(db.query.mock.calls[1][1]).toEqual([2, '  Lunch  ']);

      db.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
      await expect(dao.listByMeal(2)).resolves.toEqual([{ id: 1 }]);
      expect(db.query.mock.calls[2][0]).toContain('WHERE m.meal_id = $1');
      expect(db.query.mock.calls[2][1]).toEqual([2]);

      db.query.mockResolvedValueOnce({ rows: [{ id: 1 }, { id: 2 }] });
      await expect(dao.listAll()).resolves.toHaveLength(2);
      expect(db.query.mock.calls[3][0]).toContain('ORDER BY me.id, m.name, m.id');

      db.query.mockResolvedValueOnce({ rows: [{ '?column?': 1 }] });
      await expect(dao.hasConflictingSlotName(2, 'Lunch', 'Old')).resolves.toBe(true);
      expect(db.query.mock.calls[4][0]).toContain('sm.content <> $3');
      expect(db.query.mock.calls[4][1]).toEqual([2, 'Lunch', 'Old']);

      db.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.hasConflictingSlotName(2, 'Lunch', 'Old')).resolves.toBe(false);
    });
    
});
