import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSlotMenuService } from '../../../../src/services/slotMenuService.js';
import {
  NotFoundError,
  UnprocessableEntityError,
  ValidationError,
} from '../../../../src/errors/AppError.js';

describe('slotMenuService - White-Box Tests', () => {
  let slotMenuDao;
  let menuService;
  let tx;
  let db;
  let service;

  const futureLunchSlot = {
    id: 10,
    date: '2027-06-12',
    start_time: '12:00',
    end_time: '13:00',
    status: 'available',
    mealId: 2,
    meal: 'lunch',
  };

  beforeEach(() => {
    tx = { query: vi.fn() };
    db = { transaction: vi.fn(async (fn) => fn(tx)) };
    slotMenuDao = {
      findActiveSlot: vi.fn(),
      listActiveSlotsByDate: vi.fn().mockResolvedValue([]),
      listBySlot: vi.fn().mockResolvedValue([]),
      listBySlotIds: vi.fn().mockResolvedValue([]),
      findInSlot: vi.fn(),
      findWithMeal: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      setSource: vi.fn(),
      delete: vi.fn().mockResolvedValue(true),
    };
    menuService = {
      parseMenuId: vi.fn((val, field = 'menuId') => {
        const n = Number(val);
        if (!Number.isInteger(n) || n <= 0) {
          throw new ValidationError('Invalid id', [{ field, rule: 'invalid' }]);
        }
        return n;
      }),
      listMenus: vi.fn().mockResolvedValue([]),
      getMenuOrThrow: vi.fn(),
      saveAsTemplate: vi.fn(),
    };
    service = createSlotMenuService({
      slotMenuDao,
      menuService,
      db,
      timeZone: 'Europe/Rome',
      now: () => new Date('2026-11-29T09:00:00.000Z'),
    });
  });

  describe('input & id validation', () => {
    it('rejects non-object bodies, unknown keys, non-boolean saveAsTemplate, and invalid IDs', async () => {
      await expect(service.addSlotMenu('abc', {})).rejects.toBeInstanceOf(ValidationError);
      await expect(service.addSlotMenu(1, null)).rejects.toBeInstanceOf(ValidationError);
      await expect(service.addSlotMenu(1, [])).rejects.toBeInstanceOf(ValidationError);
      await expect(
        service.addSlotMenu(1, { name: 'A', content: 'B', unexpected: true })
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        service.addSlotMenu(1, { name: 'A', content: 'B', saveAsTemplate: 'true' })
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        service.addSlotMenu(1, { sourceMenuId: 1, fromSlotMenuId: 2 })
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(
        service.addSlotMenu(1, { fromSlotMenuId: 'invalid' })
      ).rejects.toBeInstanceOf(ValidationError);
      await expect(service.updateSlotMenu(1, 'bad', { name: 'A' })).rejects.toBeInstanceOf(
        ValidationError
      );
      await expect(service.updateSlotMenu(1, 2, {})).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe('slot locking, past check, and public/staff views', () => {
    it('locks slot row with forUpdate: true inside transaction and throws SLOT_STARTED when in the past', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce({
        id: 5,
        date: '2026-11-20',
        start_time: '12:00',
        end_time: '13:00',
        status: 'available',
        mealId: 2,
        meal: 'lunch',
      });

      await expect(service.addSlotMenu(5, { name: 'Lunch', content: 'Soup' })).rejects.toMatchObject({
        code: 'SLOT_STARTED',
      });
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(slotMenuDao.findActiveSlot).toHaveBeenCalledWith(tx, 5, { forUpdate: true });
    });

    it('throws SLOT_NOT_FOUND when locking a missing slot', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(null);
      await expect(service.addSlotMenu(999, { name: 'Lunch', content: 'Soup' })).rejects.toMatchObject({
        code: 'SLOT_NOT_FOUND',
      });
    });

    it('returns 404 in publicSlotMenus when slot is missing or status is off', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(null);
      await expect(service.publicSlotMenus(99)).rejects.toBeInstanceOf(NotFoundError);

      slotMenuDao.findActiveSlot.mockResolvedValueOnce({
        id: 7,
        date: '2027-06-12',
        start_time: '12:00',
        end_time: '13:00',
        status: 'off',
        mealId: 2,
        meal: 'lunch',
      });
      slotMenuDao.listBySlot.mockResolvedValueOnce([]);
      await expect(service.publicSlotMenus(7)).rejects.toMatchObject({ code: 'SLOT_NOT_FOUND' });
    });
  });

  describe('addSlotMenu sources, saveAsTemplate, and describeCopies', () => {
    it('flags customized template copies as variant: true and leaves matching or unlinked copies without variant', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      menuService.listMenus.mockResolvedValueOnce([
        { id: 1, name: 'Alpine', content: '<p>Base</p>' },
      ]);
      slotMenuDao.listBySlot.mockResolvedValueOnce([
        { id: 21, slotId: 10, sourceMenuId: 1, name: 'Alpine', content: '<p>Modified</p>', position: 0 },
        { id: 22, slotId: 10, sourceMenuId: 1, name: 'Alpine', content: '<p>Base</p>', position: 1 },
        { id: 23, slotId: 10, sourceMenuId: null, name: 'Alpine', content: '<p>Other</p>', position: 2 },
      ]);

      const view = await service.listSlotMenus(10);
      expect(view.editable).toBe(true);
      expect(view.menus[0]).toMatchObject({ id: 21, variant: true });
      expect(view.menus[1].variant).toBeUndefined();
      expect(view.menus[2].variant).toBeUndefined();
    });

    it('resolves sourceMenuId and supports custom overrides and saveAsTemplate', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      menuService.getMenuOrThrow.mockResolvedValueOnce({
        id: 1,
        mealId: 2,
        meal: 'lunch',
        name: 'Alpine',
        content: '<p>Stew</p>',
      });
      menuService.saveAsTemplate.mockResolvedValueOnce({ id: 55 });
      slotMenuDao.create.mockResolvedValueOnce({
        id: 70,
        slotId: 10,
        sourceMenuId: 55,
        name: 'Custom Alpine',
        content: '<p>Stew</p>',
        position: 0,
      });

      const created = await service.addSlotMenu(10, {
        sourceMenuId: 1,
        name: ' Custom Alpine ',
        saveAsTemplate: true,
      });

      expect(menuService.getMenuOrThrow).toHaveBeenCalledWith(1, tx);
      expect(menuService.saveAsTemplate).toHaveBeenCalledWith(tx, {
        mealId: 2,
        name: 'Custom Alpine',
        content: '<p>Stew</p>',
      });
      expect(slotMenuDao.create).toHaveBeenCalledWith(tx, 10, {
        sourceMenuId: 55,
        name: 'Custom Alpine',
        content: '<p>Stew</p>',
      });
      expect(created).toEqual({
        id: 70,
        sourceMenuId: 55,
        name: 'Custom Alpine',
        content: '<p>Stew</p>',
        position: 0,
      });
    });

    it('resolves fromSlotMenuId, rejects missing source copy, and rejects meal mismatch', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      slotMenuDao.findWithMeal.mockResolvedValueOnce(null);
      await expect(service.addSlotMenu(10, { fromSlotMenuId: 99 })).rejects.toMatchObject({
        code: 'SLOT_MENU_NOT_FOUND',
      });

      slotMenuDao.findActiveSlot.mockResolvedValue(futureLunchSlot);
      slotMenuDao.findWithMeal.mockResolvedValue({
        mealId: 4,
        meal: 'dinner',
        name: 'Roast',
        content: '<p>Roast</p>',
      });
      await expect(service.addSlotMenu(10, { fromSlotMenuId: 80 })).rejects.toMatchObject({
        code: 'MEAL_MISMATCH',
      });
      await expect(service.addSlotMenu(10, { fromSlotMenuId: 80 })).rejects.toBeInstanceOf(
        UnprocessableEntityError
      );
    });

    it('refuses a second menu when the slot already serves one', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      slotMenuDao.listBySlot.mockResolvedValueOnce([
        { id: 40, slotId: 10, sourceMenuId: 1, name: 'Alpine', content: '<p>Base</p>', position: 0 },
      ]);

      await expect(service.addSlotMenu(10, { name: 'Other', content: '<p>Y</p>' })).rejects
        .toMatchObject({ code: 'SLOT_MENU_LIMIT' });
      expect(slotMenuDao.create).not.toHaveBeenCalled();
    });
  });

  describe('updateSlotMenu & removeSlotMenu', () => {
    it('updates a slot copy and links a newly saved template when saveAsTemplate is true', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      slotMenuDao.findInSlot.mockResolvedValueOnce({
        id: 30,
        slotId: 10,
        sourceMenuId: null,
        name: 'Old',
        content: '<p>Old</p>',
        position: 0,
      });
      slotMenuDao.update.mockResolvedValueOnce({
        id: 30,
        slotId: 10,
        sourceMenuId: null,
        name: 'New',
        content: '<p>Old</p>',
        position: 0,
      });
      menuService.saveAsTemplate.mockResolvedValueOnce({ id: 88 });
      slotMenuDao.setSource.mockResolvedValueOnce({
        id: 30,
        slotId: 10,
        sourceMenuId: 88,
        name: 'New',
        content: '<p>Old</p>',
        position: 0,
      });

      const res = await service.updateSlotMenu(10, 30, { name: 'New', saveAsTemplate: true });
      expect(slotMenuDao.update).toHaveBeenCalledWith(tx, 30, { name: 'New', content: '<p>Old</p>' });
      expect(menuService.saveAsTemplate).toHaveBeenCalledWith(tx, {
        mealId: 2,
        name: 'New',
        content: '<p>Old</p>',
      });
      expect(slotMenuDao.setSource).toHaveBeenCalledWith(tx, 30, 88);
      expect(res.sourceMenuId).toBe(88);
    });

    it('throws SLOT_MENU_NOT_FOUND on update or remove when copy is not in slot', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      slotMenuDao.findInSlot.mockResolvedValueOnce(null);
      await expect(service.updateSlotMenu(10, 404, { name: 'X' })).rejects.toMatchObject({
        code: 'SLOT_MENU_NOT_FOUND',
      });

      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      slotMenuDao.findInSlot.mockResolvedValueOnce(null);
      await expect(service.removeSlotMenu(10, 404)).rejects.toMatchObject({
        code: 'SLOT_MENU_NOT_FOUND',
      });
    });

    it('removes a slot copy inside a transaction', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce(futureLunchSlot);
      slotMenuDao.findInSlot.mockResolvedValueOnce({ id: 30, slotId: 10 });

      await expect(service.removeSlotMenu(10, 30)).resolves.toBeUndefined();
      expect(slotMenuDao.delete).toHaveBeenCalledWith(tx, 30);
    });
  });

  describe('publicMenusByDate grouping and filtering', () => {
    it('filters out non-available slots, groups menus per slotId, and passes null meal when omitted', async () => {
      slotMenuDao.listActiveSlotsByDate.mockResolvedValueOnce([
        { id: 1, date: '2027-06-12', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' },
        { id: 2, date: '2027-06-12', start_time: '14:00', end_time: '15:00', status: 'off', mealId: 2, meal: 'lunch' },
      ]);
      slotMenuDao.listBySlotIds.mockResolvedValueOnce([
        { id: 101, slotId: 1, sourceMenuId: null, name: 'M1', content: 'C1', position: 0 },
      ]);

      const result = await service.publicMenusByDate({ date: '2027-06-12' });
      expect(slotMenuDao.listActiveSlotsByDate).toHaveBeenCalledWith('2027-06-12', null);
      expect(result).toEqual({
        date: '2027-06-12',
        meal: null,
        slots: [
          {
            slotId: 1,
            date: '2027-06-12',
            startTime: '12:00',
            endTime: '13:00',
            meal: 'lunch',
            menus: [{ id: 101, sourceMenuId: null, name: 'M1', content: 'C1', position: 0 }],
          },
        ],
      });
    });
  });
});