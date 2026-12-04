import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSlotMenuDao } from '../../../../src/dao/slotMenuDao.js';

describe('slotMenuDao - White-Box Tests', () => {
  let db;
  let tx;
  let dao;

  beforeEach(() => {
    db = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) };
    tx = { query: vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) };
    dao = createSlotMenuDao(db);
  });

  describe('findActiveSlot', () => {
    it('excludes archived slots and omits FOR UPDATE by default', async () => {
      await expect(dao.findActiveSlot(5)).resolves.toBeNull();
      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain('WHERE s.id = $1 AND s.archived_at IS NULL');
      expect(sql).not.toContain('FOR UPDATE');
      expect(params).toEqual([5]);
    });

    it('adds FOR UPDATE OF s when requested and uses transaction executor when passed first', async () => {
      const slot = { id: 5, meal: 'lunch' };
      tx.query.mockResolvedValueOnce({ rows: [slot] });

      await expect(dao.findActiveSlot(tx, 5, { forUpdate: true })).resolves.toEqual(slot);
      expect(db.query).not.toHaveBeenCalled();
      expect(tx.query.mock.calls[0][0]).toContain('FOR UPDATE OF s');
      expect(tx.query.mock.calls[0][1]).toEqual([5]);
    });
  });

  describe('listActiveSlotsByDate', () => {
    it('queries by date only when mealType is omitted or falsy', async () => {
      await dao.listActiveSlotsByDate('2026-12-01');
      const [sql, params] = db.query.mock.calls[0];
      expect(sql).toContain('WHERE s.date = $1 AND s.archived_at IS NULL');
      expect(sql).not.toContain('m.meal_type = $2');
      expect(sql).toContain('ORDER BY s.start_time, s.id');
      expect(params).toEqual(['2026-12-01']);
    });

    it('includes meal_type filter when mealType is provided and supports tx', async () => {
      tx.query.mockResolvedValueOnce({ rows: [{ id: 2 }] });
      await expect(dao.listActiveSlotsByDate(tx, '2026-12-01', 'dinner')).resolves.toEqual([{ id: 2 }]);
      const [sql, params] = tx.query.mock.calls[0];
      expect(sql).toContain('AND m.meal_type = $2');
      expect(params).toEqual(['2026-12-01', 'dinner']);
      expect(db.query).not.toHaveBeenCalled();
    });
  });

  describe('listBySlot, listBySlotIds, findInSlot, findWithMeal', () => {
    it('queries slot menus with expected ordering and short-circuits on empty slotIds', async () => {
      await expect(dao.listBySlotIds([])).resolves.toEqual([]);
      expect(db.query).not.toHaveBeenCalled();

      await dao.listBySlot(7);
      expect(db.query.mock.calls[0][0]).toContain('WHERE slot_id = $1 ORDER BY position, id');
      expect(db.query.mock.calls[0][1]).toEqual([7]);

      await dao.listBySlotIds([7, 8]);
      expect(db.query.mock.calls[1][0]).toContain('WHERE slot_id = ANY($1::int[]) ORDER BY slot_id, position, id');
      expect(db.query.mock.calls[1][1]).toEqual([[7, 8]]);
    });

    it('checks slot ownership in findInSlot and returns null when not found', async () => {
      db.query.mockResolvedValueOnce({ rows: [{ id: 4, slotId: 10 }] });
      await expect(dao.findInSlot(10, 4)).resolves.toEqual({ id: 4, slotId: 10 });
      expect(db.query.mock.calls[0][0]).toContain('WHERE id = $1 AND slot_id = $2');
      expect(db.query.mock.calls[0][1]).toEqual([4, 10]);

      db.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.findInSlot(10, 999)).resolves.toBeNull();
    });

    it('joins slots and meals in findWithMeal and uses tx when provided', async () => {
      tx.query.mockResolvedValueOnce({ rows: [{ name: 'Menu A', meal: 'lunch' }] });
      await expect(dao.findWithMeal(tx, 9)).resolves.toEqual({ name: 'Menu A', meal: 'lunch' });
      expect(db.query).not.toHaveBeenCalled();
      expect(tx.query.mock.calls[0][0]).toContain('JOIN slots s ON s.id = sm.slot_id');
      expect(tx.query.mock.calls[0][0]).toContain('JOIN meals m ON m.id = s.meal_id');
      expect(tx.query.mock.calls[0][1]).toEqual([9]);
    });
  });

  describe('create, update, setSource, delete', () => {
    it('computes next position on create, defaults sourceMenuId to null, and supports tx', async () => {
      const created = { id: 1, slotId: 5, sourceMenuId: null, name: 'Soup', content: 'Hot', position: 0 };
      db.query.mockResolvedValueOnce({ rows: [created] });

      await expect(dao.create(5, { name: 'Soup', content: 'Hot' })).resolves.toEqual(created);
      expect(db.query.mock.calls[0][0]).toContain('COALESCE(MAX(position) + 1, 0)');
      expect(db.query.mock.calls[0][1]).toEqual([5, null, 'Soup', 'Hot']);

      const linkedCreated = { id: 2, slotId: 5, sourceMenuId: 8, name: 'Stew', content: 'Warm', position: 1 };
      tx.query.mockResolvedValueOnce({ rows: [linkedCreated] });

      await expect(dao.create(tx, 5, { sourceMenuId: 8, name: 'Stew', content: 'Warm' })).resolves.toEqual(linkedCreated);
      expect(tx.query.mock.calls[0][1]).toEqual([5, 8, 'Stew', 'Warm']);
      expect(db.query).toHaveBeenCalledTimes(1);
    });

    it('updates content/name, links/unlinks sourceMenuId, and deletes rows with tx support', async () => {
      db.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.update(99, { name: 'X', content: 'Y' })).resolves.toBeNull();

      const updated = { id: 99, name: 'Updated', content: 'New' };
      tx.query.mockResolvedValueOnce({ rows: [updated] });
      await expect(dao.update(tx, 99, { name: 'Updated', content: 'New' })).resolves.toEqual(updated);
      expect(tx.query.mock.calls[0][0]).toContain('UPDATE slot_menus SET name = $2, content = $3');
      expect(tx.query.mock.calls[0][1]).toEqual([99, 'Updated', 'New']);

      db.query.mockResolvedValueOnce({ rows: [{ id: 1, sourceMenuId: 4 }] });
      await expect(dao.setSource(1, 4)).resolves.toEqual({ id: 1, sourceMenuId: 4 });
      expect(db.query.mock.calls[1][1]).toEqual([1, 4]);

      tx.query.mockResolvedValueOnce({ rows: [] });
      await expect(dao.setSource(tx, 999, null)).resolves.toBeNull();
      expect(tx.query.mock.calls[1][1]).toEqual([999, null]);

      db.query.mockResolvedValueOnce({ rows: [], rowCount: 1 });
      await expect(dao.delete(1)).resolves.toBe(true);

      tx.query.mockResolvedValueOnce({ rows: [], rowCount: 0 });
      await expect(dao.delete(tx, 1)).resolves.toBe(false);
    });
  });
});