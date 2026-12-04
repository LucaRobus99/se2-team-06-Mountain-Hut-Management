import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../helpers/dbHelper.js';
import { createMenuDao } from '../../../src/dao/menuDao.js';
import { createSlotMenuDao } from '../../../src/dao/slotMenuDao.js';
import { createMealDao } from '../../../src/dao/mealDao.js';

describe('MH-10 menu DAOs - Integration Tests', () => {
  let db;
  let menuDao;
  let slotMenuDao;
  let mealDao;

  beforeEach(() => {
    db = createTestDb();
    menuDao = createMenuDao(db);
    slotMenuDao = createSlotMenuDao(db);
    mealDao = createMealDao(db);
  });

  afterEach(async () => {
    await db.close();
  });

  describe('mealDao', () => {
    it('finds meals by id and by type', async () => {
      await expect(mealDao.findById(2)).resolves.toEqual({ id: 2, mealType: 'lunch' });
      await expect(mealDao.findByType('dinner')).resolves.toEqual({ id: 4, mealType: 'dinner' });
      await expect(mealDao.findById(99)).resolves.toBeNull();
      await expect(mealDao.findByType('brunch')).resolves.toBeNull();
    });
  });

  describe('menuDao (library)', () => {
    it('creates, finds, updates, lists and deletes templates', async () => {
      const created = await menuDao.createMenu({ mealId: 2, name: 'Refuge Classic', content: 'Polenta' });
      expect(created).toMatchObject({ mealId: 2, meal: 'lunch', name: 'Refuge Classic', content: 'Polenta' });
      expect(created.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);

      await expect(menuDao.findById(created.id)).resolves.toMatchObject({ name: 'Refuge Classic' });
      await expect(menuDao.findById(999999)).resolves.toBeNull();

      const updated = await menuDao.updateMenu(created.id, { name: 'Refuge Classic Updated', content: 'Beef' });
      expect(updated).toMatchObject({ id: created.id, name: 'Refuge Classic Updated', content: 'Beef' });
      expect(updated.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      await expect(menuDao.updateMenu(99999, { name: 'x', content: 'y' })).resolves.toBeNull();

      expect((await menuDao.listByMeal(2)).map((m) => m.name)).toContain('Refuge Classic Updated');
      const all = await menuDao.listAll();
      expect(all.length).toBeGreaterThanOrEqual(7);
      expect(all[0]).toHaveProperty('meal');

      await expect(menuDao.deleteMenu(created.id)).resolves.toBe(true);
      await expect(menuDao.deleteMenu(created.id)).resolves.toBe(false);
    });

    it('stores multiple menus with the same name under distinct ids and preserves ordering', async () => {
      const existing = (await menuDao.listByMeal(2))
        .filter((m) => m.name === 'Mountain lunch')
        .map((m) => m.id);

      const first = await menuDao.createMenu({ mealId: 2, name: 'Mountain lunch', content: 'first' });
      const second = await menuDao.createMenu({ mealId: 2, name: 'Mountain lunch', content: 'second' });

      const sameName = (await menuDao.listByMeal(2)).filter((m) => m.name === 'Mountain lunch');
      expect(sameName.map((m) => m.id)).toEqual([...existing, first.id, second.id]);

      const all = await menuDao.listAll();
      for (let i = 1; i < all.length; i++) {
        const prev = all[i - 1];
        const curr = all[i];
        expect(
          prev.mealId < curr.mealId ||
            (prev.mealId === curr.mealId &&
              (prev.name.localeCompare(curr.name) < 0 ||
                (prev.name === curr.name && prev.id <= curr.id)))
        ).toBe(true);
      }
    });

    it('defaults updated_at in the same format the DAO writes', async () => {
      const { rows } = await db.query(
        "INSERT INTO menus (meal_id, name, content) VALUES (1, 'Default stamp', 'x') RETURNING updated_at"
      );
      expect(rows[0].updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    it('supports passing an explicit transaction executor and rolls back on error', async () => {
      let createdId;

      await db.transaction(async (tx) => {
        const created = await menuDao.createMenu(tx, {
          mealId: 2,
          name: 'Tx Menu',
          content: 'Soup',
        });
        createdId = created.id;
        await expect(menuDao.findById(tx, created.id)).resolves.toMatchObject({ name: 'Tx Menu' });
        await menuDao.updateMenu(tx, created.id, { name: 'Tx Menu', content: 'Updated Soup' });
        await expect(menuDao.deleteMenu(tx, created.id)).resolves.toBe(true);
      });

      await expect(menuDao.findById(createdId)).resolves.toBeNull();

      let rolledBackId;
      await expect(
        db.transaction(async (tx) => {
          const created = await menuDao.createMenu(tx, {
            mealId: 2,
            name: 'Rolled Back Menu',
            content: 'Temp',
          });
          rolledBackId = created.id;
          throw new Error('force rollback');
        })
      ).rejects.toThrow('force rollback');

      await expect(menuDao.findById(rolledBackId)).resolves.toBeNull();
    });
  });

  describe('slotMenuDao (slot copies)', () => {
    it('finds only active slots, with their meal', async () => {
      await expect(slotMenuDao.findActiveSlot(3)).resolves.toMatchObject({
        id: 3,
        mealId: 2,
        meal: 'lunch',
        start_time: '12:00',
      });
      await db.transaction(async (tx) => {
        await expect(slotMenuDao.findActiveSlot(tx, 3, { forUpdate: true })).resolves.toMatchObject({ id: 3 });
      });
      await db.query("UPDATE slots SET archived_at = '2026-11-01T00:00:00.000Z' WHERE id = 3");
      await expect(slotMenuDao.findActiveSlot(3)).resolves.toBeNull();
      await expect(slotMenuDao.findActiveSlot(99999)).resolves.toBeNull();
    });

    it('lists active slots of a date, optionally of one meal', async () => {
      const all = await slotMenuDao.listActiveSlotsByDate('2026-11-15', null);
      expect(all.map((s) => s.id)).toEqual([1, 2, 3, 4, 5, 6, 7]);
      const lunch = await slotMenuDao.listActiveSlotsByDate('2026-11-15', 'lunch');
      expect(lunch.map((s) => s.id)).toEqual([3, 4]);
    });

    it('creates copies at the next position, lists, edits, links and deletes them', async () => {
      const first = await slotMenuDao.create(9, { name: 'Copy', content: 'Soup' });
      const second = await slotMenuDao.create(9, { sourceMenuId: 2, name: 'Mountain lunch', content: 'Polenta' });
      expect(first).toMatchObject({ slotId: 9, sourceMenuId: null, position: 0 });
      expect(second).toMatchObject({ sourceMenuId: 2, position: 1 });

      expect((await slotMenuDao.listBySlot(9)).map((m) => m.id)).toEqual([first.id, second.id]);
      const grouped = await slotMenuDao.listBySlotIds([3, 9]);
      expect(grouped.map((m) => m.slotId)).toEqual([3, 3, 9, 9]);
      await expect(slotMenuDao.listBySlotIds([])).resolves.toEqual([]);

      await expect(slotMenuDao.findInSlot(9, first.id)).resolves.toMatchObject({ id: first.id });
      await expect(slotMenuDao.findInSlot(3, first.id)).resolves.toBeNull();

      const edited = await slotMenuDao.update(first.id, { name: 'Copy', content: 'Beef' });
      expect(edited.content).toBe('Beef');
      await expect(slotMenuDao.update(99999, { name: 'x', content: 'y' })).resolves.toBeNull();

      await expect(slotMenuDao.setSource(first.id, 3)).resolves.toMatchObject({ sourceMenuId: 3 });
      await expect(slotMenuDao.setSource(99999, 3)).resolves.toBeNull();

      await expect(slotMenuDao.delete(first.id)).resolves.toBe(true);
      await expect(slotMenuDao.delete(first.id)).resolves.toBe(false);
    });

    it('finds any slot menu with the meal of its slot', async () => {
      await expect(slotMenuDao.findWithMeal(3)).resolves.toMatchObject({
        sourceMenuId: 5,
        name: 'Hut dinner',
        content: 'Pasta, main course and dessert',
        mealId: 4,
        meal: 'dinner',
      });
      await expect(slotMenuDao.findWithMeal(99999)).resolves.toBeNull();
    });

    it('keeps the copy when its template is deleted and drops copies with their slot', async () => {
      await menuDao.deleteMenu(2);
      const [copy] = await slotMenuDao.listBySlot(3);
      expect(copy).toMatchObject({
        name: 'Mountain lunch',
        content: 'Polenta with cheese and a dessert',
        sourceMenuId: null,
      });

      await db.query('DELETE FROM slot_tables WHERE slot_id = 3');
      await db.query('DELETE FROM slots WHERE id = 3');
      await expect(slotMenuDao.listBySlot(3)).resolves.toEqual([]);
    });
  });
});