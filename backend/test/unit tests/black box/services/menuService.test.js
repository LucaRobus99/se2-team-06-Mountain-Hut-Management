import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMenuService } from '../../../../src/services/menuService.js';
import { createSlotMenuService } from '../../../../src/services/slotMenuService.js';
import { ConflictError, NotFoundError, UnprocessableEntityError, ValidationError } from '../../../../src/errors/AppError.js';

/**
 * Black-box view of the MH-10 rules through the two services, with an
 * in-memory fake of the DAOs (no SQL details assumed).
 */
function fakeStore(now) {
  const menus = new Map([[1, { id: 1, mealId: 2, meal: 'lunch', name: 'Alpine', content: 'Stew' }]]);
  const slots = new Map([
    [10, { id: 10, date: '2027-06-12', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' }],
    [11, { id: 11, date: '2027-06-13', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' }],
    [12, { id: 12, date: '2026-11-20', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' }],
    [13, { id: 13, date: '2027-06-12', start_time: '19:00', end_time: '20:00', status: 'off', mealId: 4, meal: 'dinner' }],
  ]);
  const copies = new Map();
  let nextId = 100;
  const menuDao = {
    createMenu: async (_tx, input) => {
      const row = { id: nextId++, meal: input.mealId === 2 ? 'lunch' : 'dinner', ...input };
      menus.set(row.id, row);
      return row;
    },
    findById: async (...a) => menus.get(a.at(-1)) ?? null,
    findByMealAndName: async (...a) => [...menus.values()].find((m) => m.mealId === a.at(-2) && m.name.toLowerCase() === a.at(-1).toLowerCase()) ?? null,
    hasConflictingSlotName: async (_tx, mealId, name, content) => [...copies.values()].some(c=>slots.get(c.slotId).mealId===mealId && c.name.toLowerCase()===name.toLowerCase() && c.content!==content),
    updateMenu: async (_tx, id, input) => Object.assign(menus.get(id), input),
    listByMeal: async (mealId) => [...menus.values()].filter((m) => m.mealId === mealId),
    listAll: async () => [...menus.values()],
    deleteMenu: async (_tx, id) => {
      for (const c of copies.values()) if (c.sourceMenuId === id) c.sourceMenuId = null;
      return menus.delete(id);
    },
  };
  const mealDao = {
    findById: async (id) => ({ 2: { id: 2, mealType: 'lunch' }, 4: { id: 4, mealType: 'dinner' } })[id] ?? null,
    findByType: async (t) => ({ lunch: { id: 2, mealType: 'lunch' }, dinner: { id: 4, mealType: 'dinner' } })[t] ?? null,
  };
  const slotMenuDao = {
    findActiveSlot: async (...a) => slots.get(typeof a[0] === 'object' ? a[1] : a[0]) ?? null,
    listActiveSlotsByDate: async (date) => [...slots.values()].filter((s) => s.date === date),
    listBySlot: async (slotId) => [...copies.values()].filter((c) => c.slotId === slotId),
    listByMealAndName: async (_tx, mealId, name) => [...copies.values()].filter(c => slots.get(c.slotId).mealId===mealId && c.name.toLowerCase()===name.toLowerCase()),
    listBySlotIds: async (ids) => [...copies.values()].filter((c) => ids.includes(c.slotId)),
    findInSlot: async (_tx, slotId, id) => (copies.get(id)?.slotId === slotId ? copies.get(id) : null),
    findWithMeal: async (_tx, id) => {
      const copy = copies.get(id);
      if (!copy) return null;
      const slot = slots.get(copy.slotId);
      return { ...copy, mealId: slot.mealId, meal: slot.meal };
    },
    create: async (_tx, slotId, input) => {
      const row = { id: nextId++, slotId, position: 0, ...input };
      copies.set(row.id, row);
      return row;
    },
    update: async (_tx, id, input) => Object.assign(copies.get(id), input),
    setSource: async (_tx, id, sourceMenuId) => Object.assign(copies.get(id), { sourceMenuId }),
    delete: async (_tx, id) => copies.delete(id),
  };
  const db = { transaction: async (fn) => fn({ query: vi.fn() }) };
  const menuService = createMenuService({ menuDao, mealDao, db });
  const slotMenuService = createSlotMenuService({ slotMenuDao, menuService, db, timeZone: 'Europe/Rome', now: () => now });
  return { menuService, slotMenuService, copies };
}

describe('MH-10 menus - Black-Box Unit Tests', () => {
  let menuService;
  let slotMenuService;
  let copies;

  beforeEach(() => {
    ({ menuService, slotMenuService, copies } = fakeStore(new Date('2026-11-29T09:00:00.000Z')));
  });

  it('rejects duplicate slot names and changed content under an existing name', async () => {
    const a = await slotMenuService.addSlotMenu(10, {sourceMenuId:1});
    await expect(slotMenuService.addSlotMenu(10, {sourceMenuId:1})).rejects.toMatchObject({code:'MENU_CONFLICT'});
    await expect(slotMenuService.addSlotMenu(11, {name:' alpine ',content:'Soup'})).rejects.toMatchObject({code:'MENU_CONFLICT'});
    await expect(slotMenuService.updateSlotMenu(10, a.id, {content:'Soup'})).rejects.toMatchObject({code:'MENU_CONFLICT'});
    await expect(slotMenuService.addSlotMenu(11, {sourceMenuId:1})).resolves.toMatchObject({name:'Alpine'});
    await slotMenuService.updateSlotMenu(10, a.id, {name:'Alpine special',content:'Soup'});
    expect((await slotMenuService.listSlotMenus(10)).menus[0]).toMatchObject({variant:true,name:'Alpine special'});
  });

  it('a slot starts with no menu and can serve several', async () => {
    expect((await slotMenuService.listSlotMenus(10)).menus).toEqual([]);
    await slotMenuService.addSlotMenu(10, { sourceMenuId: 1 });
    await slotMenuService.addSlotMenu(10, { name: 'Veggie', content: 'Soup' });
    expect((await slotMenuService.listSlotMenus(10)).menus).toHaveLength(2);
  });

  it('modifying a menu shared by two slots changes only the edited slot', async () => {
    const a = await slotMenuService.addSlotMenu(10, { sourceMenuId: 1 });
    await slotMenuService.addSlotMenu(11, { sourceMenuId: 1 });
    await slotMenuService.updateSlotMenu(10, a.id, { name:'Alpine special', content: 'Beef' });

    expect((await slotMenuService.listSlotMenus(10)).menus[0].content).toBe('Beef');
    expect((await slotMenuService.listSlotMenus(11)).menus[0].content).toBe('Stew');
    expect((await menuService.getMenuById(1)).content).toBe('Stew');
  });

  it('a past slot keeps its menu: no changes, and template edits or deletes do not reach it', async () => {
    copies.set(50, { id: 50, slotId: 12, sourceMenuId: 1, name: 'Alpine', content: 'Stew', position: 0 });
    await expect(slotMenuService.addSlotMenu(12, { name: 'x', content: 'y' })).rejects.toBeInstanceOf(UnprocessableEntityError);
    await expect(slotMenuService.updateSlotMenu(12, 50, { content: 'x' })).rejects.toBeInstanceOf(UnprocessableEntityError);
    await expect(slotMenuService.removeSlotMenu(12, 50)).rejects.toBeInstanceOf(UnprocessableEntityError);

    await menuService.updateMenu(1, { content: 'Changed' });
    await menuService.deleteMenu(1);
    expect((await slotMenuService.listSlotMenus(12)).menus[0]).toMatchObject({ content: 'Stew', sourceMenuId: null });
  });

  it('a menu can be removed from a future slot only, leaving other slots untouched', async () => {
    const a = await slotMenuService.addSlotMenu(10, { sourceMenuId: 1 });
    await slotMenuService.addSlotMenu(11, { sourceMenuId: 1 });
    await slotMenuService.removeSlotMenu(10, a.id);
    expect((await slotMenuService.listSlotMenus(10)).menus).toEqual([]);
    expect((await slotMenuService.listSlotMenus(11)).menus).toHaveLength(1);
  });

  it('a template can be reused and changed for one slot', async () => {
    const copy = await slotMenuService.addSlotMenu(10, { sourceMenuId: 1, name:'Alpine special', content: 'Stew <b>and</b> polenta' });
    expect(copy).toMatchObject({ sourceMenuId: 1, name: 'Alpine special', content: 'Stew <b>and</b> polenta' });
    expect((await menuService.getMenuById(1)).content).toBe('Stew');
  });

  it('rejects a template of another meal, duplicate names and unknown ids', async () => {
    await expect(slotMenuService.addSlotMenu(13, { sourceMenuId: 1 })).rejects.toMatchObject({ code: 'MEAL_MISMATCH' });
    await expect(menuService.createMenu({ meal: 'lunch', name: 'Alpine', content: 'x' })).rejects.toBeInstanceOf(ConflictError);
    await expect(menuService.getMenuById(999)).rejects.toBeInstanceOf(NotFoundError);
    await expect(slotMenuService.listSlotMenus(999)).rejects.toBeInstanceOf(NotFoundError);
    await expect(slotMenuService.addSlotMenu(10, {})).rejects.toBeInstanceOf(ValidationError);
  });

  it('the public listing shows each served slot of the day with its own menus', async () => {
    await slotMenuService.addSlotMenu(10, { sourceMenuId: 1 });
    const result = await slotMenuService.publicMenusByDate({ date: '2027-06-12' });
    // Slot 13 is switched off: hikers do not see it.
    expect(result.slots.map((s) => [s.slotId, s.menus.length])).toEqual([[10, 1]]);
    await expect(slotMenuService.publicSlotMenus(13)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('a menu served in a past slot can be reused (and changed) for a future one', async () => {
    copies.set(50, { id: 50, slotId: 12, sourceMenuId: null, name: 'Last week', content: 'Gnocchi', position: 0 });
    const copy = await slotMenuService.addSlotMenu(10, { fromSlotMenuId: 50, name:'Last week special', content: 'Gnocchi <i>al burro</i>' });
    expect(copy).toMatchObject({ name: 'Last week special', content: 'Gnocchi <i>al burro</i>' });
    expect(copies.get(50).content).toBe('Gnocchi');
  });

  it('supports meal and mealId in createMenu and listMenus, and rejects invalid or unknown meals', async () => {
    const byIdMeal = await menuService.createMenu({
      mealId: 4,
      name: 'Hut Supper',
      content: 'Polenta',
    });
    expect(byIdMeal).toMatchObject({ mealId: 4, name: 'Hut Supper', content: 'Polenta' });

    const byTypeMeal = await menuService.createMenu({
      meal: 'LUNCH',
      name: 'Midday Plate',
      content: 'Pasta',
    });
    expect(byTypeMeal).toMatchObject({ mealId: 2, name: 'Midday Plate' });

    const all = await menuService.listMenus();
    expect(all.length).toBeGreaterThanOrEqual(3);

    const dinnerOnly = await menuService.listMenus({ meal: 'dinner' });
    expect(dinnerOnly.map((m) => m.name)).toContain('Hut Supper');

    await expect(menuService.createMenu({})).rejects.toBeInstanceOf(ValidationError);
    await expect(menuService.createMenu({ meal: 'brunch', name: 'x', content: 'y' })).rejects.toBeInstanceOf(ValidationError);
    await expect(menuService.createMenu({ mealId: 999, name: 'x', content: 'y' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(menuService.listMenus({ meal: 'invalid' })).rejects.toBeInstanceOf(ValidationError);
  });

  it('supports partial updates, checks rename conflicts, and validates ids on update and delete', async () => {
    const created = await menuService.createMenu({
      meal: 'lunch',
      name: 'Trail Snack',
      content: 'Sandwich',
    });

    const onlyContent = await menuService.updateMenu(created.id, { content: 'Wraps' });
    expect(onlyContent).toMatchObject({ id: created.id, name: 'Trail Snack', content: 'Wraps' });

    const onlyName = await menuService.updateMenu(created.id, { name: 'Trail Snack Plus' });
    expect(onlyName).toMatchObject({ id: created.id, name: 'Trail Snack Plus', content: 'Wraps' });

    await expect(
      menuService.updateMenu(created.id, { name: 'Alpine' })
    ).rejects.toMatchObject({ code: 'MENU_CONFLICT' });

    await expect(menuService.updateMenu('abc', { name: 'x' })).rejects.toBeInstanceOf(ValidationError);
    await expect(menuService.updateMenu(999, { name: 'x' })).rejects.toBeInstanceOf(NotFoundError);
    await expect(menuService.deleteMenu('abc')).rejects.toBeInstanceOf(ValidationError);
    await expect(menuService.deleteMenu(999)).rejects.toBeInstanceOf(NotFoundError);
  });
  
});
