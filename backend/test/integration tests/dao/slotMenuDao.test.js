import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../helpers/dbHelper.js';
import { createSlotMenuDao } from '../../../src/dao/slotMenuDao.js';

describe('slotMenuDao - Integration Tests', () => {
  let db;
  let dao;

  beforeEach(async () => {
    db = createTestDb();
    await db.ready();
    dao = createSlotMenuDao(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it('finds active slots, skips archived ones, and filters by date and meal', async () => {
    const active = await dao.findActiveSlot(3);
    expect(active).toMatchObject({
      id: 3,
      date: '2026-11-15',
      start_time: '12:00',
      mealId: 2,
      meal: 'lunch',
    });

    const allDay = await dao.listActiveSlotsByDate('2026-11-15');
    expect(allDay.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);

    const lunchOnly = await dao.listActiveSlotsByDate('2026-11-15', 'lunch');
    expect(lunchOnly.map((s) => s.id)).toEqual([3, 4]);

    await db.query("UPDATE slots SET archived_at = '2026-11-10T00:00:00.000Z' WHERE id = 3");
    await expect(dao.findActiveSlot(3)).resolves.toBeNull();

    const afterArchive = await dao.listActiveSlotsByDate('2026-11-15', 'lunch');
    expect(afterArchive.map((s) => s.id)).toEqual([4]);
  });

  it('supports row locking with forUpdate inside a transaction', async () => {
    await db.transaction(async (tx) => {
      const locked = await dao.findActiveSlot(tx, 4, { forUpdate: true });
      expect(locked).toMatchObject({ id: 4, meal: 'lunch' });
    });
  });

  it('creates sequential slot menus, lists by slot and slotIds, updates, links/unlinks source, and deletes', async () => {
    const first = await dao.create(9, { name: 'Mountain Special', content: 'Polenta' });
    const second = await dao.create(9, {
      sourceMenuId: 2,
      name: '  mountain special  ',
      content: 'Polenta e funghi',
    });

    expect(first).toMatchObject({
      slotId: 9,
      sourceMenuId: null,
      name: 'Mountain Special',
      content: 'Polenta',
      position: 0,
    });
    expect(second).toMatchObject({
      slotId: 9,
      sourceMenuId: 2,
      position: 1,
    });

    const bySlot = await dao.listBySlot(9);
    expect(bySlot.map((m) => m.id)).toEqual([first.id, second.id]);

    const byIds = await dao.listBySlotIds([9, 3]);
    expect(byIds.length).toBeGreaterThanOrEqual(2);
    expect(byIds.filter((m) => m.slotId === 9).map((m) => m.id)).toEqual([first.id, second.id]);
    await expect(dao.listBySlotIds([])).resolves.toEqual([]);

    await expect(dao.findInSlot(9, first.id)).resolves.toMatchObject({ id: first.id });
    await expect(dao.findInSlot(4, first.id)).resolves.toBeNull();

    const withMeal = await dao.findWithMeal(first.id);
    expect(withMeal).toMatchObject({
      sourceMenuId: null,
      name: 'Mountain Special',
      content: 'Polenta',
      meal: 'lunch',
    });

    // findWithMeal still resolves even if the slot is archived
    await db.query("UPDATE slots SET archived_at = '2026-11-10T00:00:00.000Z' WHERE id = 9");
    await expect(dao.findWithMeal(first.id)).resolves.toMatchObject({
      name: 'Mountain Special',
      meal: 'lunch',
    });

    const updated = await dao.update(first.id, {
      name: 'Mountain Special Updated',
      content: 'Polenta con formaggio',
    });
    expect(updated).toMatchObject({
      id: first.id,
      name: 'Mountain Special Updated',
      content: 'Polenta con formaggio',
    });
    expect(updated.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    await expect(dao.update(999999, { name: 'Nope', content: 'Nope' })).resolves.toBeNull();

    const linked = await dao.setSource(first.id, 2);
    expect(linked).toMatchObject({ id: first.id, sourceMenuId: 2 });

    const unlinked = await dao.setSource(first.id, null);
    expect(unlinked).toMatchObject({ id: first.id, sourceMenuId: null });
    await expect(dao.setSource(999999, 2)).resolves.toBeNull();

    await expect(dao.delete(first.id)).resolves.toBe(true);
    await expect(dao.delete(first.id)).resolves.toBe(false);
    await expect(dao.delete(second.id)).resolves.toBe(true);
  });

  it('cascades deletion when a slot is deleted', async () => {
    const created = await dao.create(9, { name: 'Cascade Menu', content: 'Soup' });
    await expect(dao.findInSlot(9, created.id)).resolves.toMatchObject({ id: created.id });

    await db.query('DELETE FROM slot_tables WHERE slot_id = 9');
    await db.query('DELETE FROM slots WHERE id = 9');

    await expect(dao.listBySlot(9)).resolves.toEqual([]);
  });
});