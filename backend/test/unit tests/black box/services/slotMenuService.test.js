import { describe, it, expect, beforeEach } from 'vitest';
import { createSlotMenuService } from '../../../../src/services/slotMenuService.js';
import { createMenuService } from '../../../../src/services/menuService.js';
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../../../src/errors/AppError.js';

function createFakeEnvironment(currentDateIso = '2026-11-29T09:00:00.000Z') {
  const meals = new Map([
    [2, { id: 2, mealType: 'lunch' }],
    [4, { id: 4, mealType: 'dinner' }],
  ]);
  const menus = new Map([
    [1, { id: 1, mealId: 2, meal: 'lunch', name: 'Alpine', content: '<p>Stew</p>' }],
    [2, { id: 2, mealId: 4, meal: 'dinner', name: 'Hut Supper', content: '<p>Roast</p>' }],
  ]);
  const slots = new Map([
    [10, { id: 10, date: '2027-06-12', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' }],
    [11, { id: 11, date: '2027-06-13', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' }],
    [12, { id: 12, date: '2026-11-20', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' }],
    [13, { id: 13, date: '2027-06-12', start_time: '19:00', end_time: '20:00', status: 'off', mealId: 4, meal: 'dinner' }],
    [14, { id: 14, date: '2027-06-12', start_time: '18:30', end_time: '20:00', status: 'available', mealId: 4, meal: 'dinner' }],
  ]);
  const copies = new Map();
  let nextId = 200;

  const menuDao = {
    createMenu: async (_tx, data) => {
      const row = {
        id: nextId++,
        meal: meals.get(data.mealId)?.mealType ?? 'lunch',
        ...data,
      };
      menus.set(row.id, row);
      return row;
    },
    findById: async (...args) => menus.get(args.at(-1)) ?? null,
    updateMenu: async (_tx, id, patch) => {
      const current = menus.get(id);
      if (!current) return null;
      Object.assign(current, patch);
      return current;
    },
    listByMeal: async (mealId) => [...menus.values()].filter((m) => m.mealId === mealId),
    listAll: async () => [...menus.values()],
    deleteMenu: async (_tx, id) => {
      for (const c of copies.values()) {
        if (c.sourceMenuId === id) c.sourceMenuId = null;
      }
      return menus.delete(id);
    },
  };

  const mealDao = {
    findById: async (id) => meals.get(id) ?? null,
    findByType: async (type) => [...meals.values()].find((m) => m.mealType === type) ?? null,
  };

  const slotMenuDao = {
    findActiveSlot: async (...args) => {
      const slotId = typeof args[0] === 'object' ? args[1] : args[0];
      return slots.get(slotId) ?? null;
    },
    listActiveSlotsByDate: async (date, mealType) =>
      [...slots.values()].filter((s) => s.date === date && (!mealType || s.meal === mealType)),
    listBySlot: async (slotId) => [...copies.values()].filter((c) => c.slotId === slotId),
    listBySlotIds: async (ids) => [...copies.values()].filter((c) => ids.includes(c.slotId)),
    findInSlot: async (_tx, slotId, slotMenuId) => {
      const row = copies.get(slotMenuId);
      return row && row.slotId === slotId ? row : null;
    },
    findWithMeal: async (_tx, id) => {
      const row = copies.get(id);
      if (!row) return null;
      const slot = slots.get(row.slotId);
      return { ...row, mealId: slot.mealId, meal: slot.meal };
    },
    create: async (_tx, slotId, data) => {
      const existing = [...copies.values()].filter((c) => c.slotId === slotId);
      const position = existing.length ? Math.max(...existing.map((e) => e.position)) + 1 : 0;
      const row = { id: nextId++, slotId, position, ...data };
      copies.set(row.id, row);
      return row;
    },
    update: async (_tx, id, patch) => {
      const row = copies.get(id);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    setSource: async (_tx, id, sourceMenuId) => {
      const row = copies.get(id);
      if (!row) return null;
      row.sourceMenuId = sourceMenuId;
      return row;
    },
    delete: async (_tx, id) => copies.delete(id),
  };

  const db = { transaction: async (fn) => fn({}) };
  const menuService = createMenuService({ menuDao, mealDao, db });
  const service = createSlotMenuService({
    slotMenuDao,
    menuService,
    db,
    timeZone: 'Europe/Rome',
    now: () => new Date(currentDateIso),
  });

  return { service, menuService, copies, slots, menus };
}

describe('slotMenuService - Black-Box Tests', () => {
  let service;
  let menuService;
  let copies;

  beforeEach(() => {
    ({ service, menuService, copies } = createFakeEnvironment());
  });

  it('starts empty, adds multiple menus to a slot, and can leave the slot empty again', async () => {
    const initial = await service.listSlotMenus(10);
    expect(initial).toMatchObject({ slotId: 10, meal: 'lunch', editable: true, menus: [] });

    const fromTemplate = await service.addSlotMenu(10, { sourceMenuId: 1 });
    const oneOff = await service.addSlotMenu(10, { name: 'Pasta', content: '<p>Gnocchi</p>' });

    expect(fromTemplate).toMatchObject({ sourceMenuId: 1, name: 'Alpine', position: 0 });
    expect(oneOff).toMatchObject({ sourceMenuId: null, name: 'Pasta', position: 1 });

    await service.removeSlotMenu(10, fromTemplate.id);
    await service.removeSlotMenu(10, oneOff.id);
    expect((await service.listSlotMenus(10)).menus).toEqual([]);
  });

  it('edits only the target slot copy, marks customized copies as variant, and leaves template unchanged', async () => {
    const fromTemplate = await service.addSlotMenu(10, { sourceMenuId: 1 });
    const initialList = await service.listSlotMenus(10);
    expect(initialList.menus[0].variant).toBeUndefined();

    await service.updateSlotMenu(10, fromTemplate.id, {
      name: 'Alpine Special',
      content: '<p>Updated Stew</p>',
    });

    const updatedList = await service.listSlotMenus(10);
    expect(updatedList.menus[0]).toMatchObject({
      name: 'Alpine Special',
      content: '<p>Updated Stew</p>',
      variant: true,
    });
    expect((await menuService.getMenuById(1)).content).toBe('<p>Stew</p>');
  });

  it('reuses a past slot menu into a future slot without mutating the past copy', async () => {
    copies.set(90, {
      id: 90,
      slotId: 12,
      sourceMenuId: null,
      name: 'Past Lunch',
      content: '<p>Original</p>',
      position: 0,
    });

    const reused = await service.addSlotMenu(10, {
      fromSlotMenuId: 90,
      name: 'Past Lunch Special',
      content: '<p>Modified</p>',
    });

    expect(reused).toMatchObject({ name: 'Past Lunch Special', content: '<p>Modified</p>' });
    expect(copies.get(90).content).toBe('<p>Original</p>');

    await expect(service.addSlotMenu(13, { fromSlotMenuId: 90 })).rejects.toMatchObject({
      code: 'MEAL_MISMATCH',
    });
  });

  it('blocks modifications on started slots and hides switched-off slots from public views', async () => {
    copies.set(91, {
      id: 91,
      slotId: 12,
      sourceMenuId: null,
      name: 'Started Menu',
      content: '<p>Served</p>',
      position: 0,
    });

    const pastView = await service.listSlotMenus(12);
    expect(pastView.editable).toBe(false);

    await expect(service.addSlotMenu(12, { name: 'X', content: 'Y' })).rejects.toBeInstanceOf(
      UnprocessableEntityError
    );
    await expect(service.updateSlotMenu(12, 91, { content: 'Z' })).rejects.toMatchObject({
      code: 'SLOT_STARTED',
    });
    await expect(service.removeSlotMenu(12, 91)).rejects.toMatchObject({
      code: 'SLOT_STARTED',
    });

    const publicDay = await service.publicMenusByDate({ date: '2027-06-12' });
    expect(publicDay.slots.map((s) => s.slotId)).toEqual([10, 14]);
    expect(publicDay.meal).toBeNull();

    const publicDinnerOnly = await service.publicMenusByDate({ date: '2027-06-12', meal: 'dinner' });
    expect(publicDinnerOnly.slots.map((s) => s.slotId)).toEqual([14]);
    expect(publicDinnerOnly.meal).toBe('dinner');

    await expect(service.publicSlotMenus(13)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('supports saveAsTemplate on create and update, allows repeated names, and rejects invalid inputs', async () => {
    const saved = await service.addSlotMenu(10, {
      name: 'Hut Special',
      content: '<p>Polenta</p>',
      saveAsTemplate: true,
    });
    expect(saved.sourceMenuId).toBeDefined();
    expect((await menuService.getMenuById(saved.sourceMenuId)).name).toBe('Hut Special');

    // Repeated names are allowed
    const repeated = await service.addSlotMenu(10, {
      name: 'Hut Special',
      content: '<p>Different Polenta</p>',
    });
    expect(repeated.name).toBe('Hut Special');

    // Updating a slot menu with saveAsTemplate links to a newly created template
    const promoted = await service.updateSlotMenu(10, repeated.id, {
      name: 'Promoted Polenta',
      saveAsTemplate: true,
    });
    expect(promoted.sourceMenuId).toBeDefined();
    expect(promoted.sourceMenuId).not.toBe(saved.sourceMenuId);
    expect((await menuService.getMenuById(promoted.sourceMenuId)).name).toBe('Promoted Polenta');

    // Invalid inputs and source conflicts
    await expect(
      service.addSlotMenu(10, { sourceMenuId: 1, fromSlotMenuId: 90 })
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.addSlotMenu(10, { name: 'X', content: 'Y', extraField: true })
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      service.addSlotMenu(10, { name: 'X', content: 'Y', saveAsTemplate: 'yes' })
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(service.updateSlotMenu(10, 999999, { name: 'Missing' })).rejects.toBeInstanceOf(
      NotFoundError
    );
    await expect(service.publicMenusByDate({})).rejects.toBeInstanceOf(ValidationError);
    await expect(service.publicMenusByDate({ date: 'bad-date' })).rejects.toBeInstanceOf(ValidationError);
    await expect(service.publicMenusByDate({ date: '2027-06-12', meal: 'brunch' })).rejects.toBeInstanceOf(
      ValidationError
    );
  });
});