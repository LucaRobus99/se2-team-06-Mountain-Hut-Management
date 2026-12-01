import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSlotMenuService } from '../../../../src/services/slotMenuService.js';
import {
  ConflictError,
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

  beforeEach(() => {
    tx = { query: vi.fn() };
    db = { transaction: vi.fn(async (fn) => fn(tx)) };
    slotMenuDao = {
      findActiveSlot: vi.fn(),
      listActiveSlotsByDate: vi.fn().mockResolvedValue([]),
      listBySlot: vi.fn().mockResolvedValue([]),
      listBySlotIds: vi.fn().mockResolvedValue([]),
      listByMealAndName: vi.fn().mockResolvedValue([]),
      findInSlot: vi.fn(),
      findWithMeal: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      setSource: vi.fn(),
      delete: vi.fn().mockResolvedValue(true),
    };
    menuService = {
      parseMenuId: vi.fn((val) => Number(val)),
      listMenus: vi.fn().mockResolvedValue([]),
      findByName: vi.fn().mockResolvedValue(null),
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

  describe('describeCopies and validateCopyName branches', () => {
    it('flags variant and ambiguous copies with displayName in listSlotMenus', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValueOnce({
        id: 10,
        date: '2027-06-12',
        start_time: '12:00',
        end_time: '13:00',
        status: 'available',
        mealId: 2,
        meal: 'lunch',
      });
      menuService.listMenus.mockResolvedValueOnce([
        { id: 1, name: 'Alpine', content: '<p>Base</p>' },
      ]);
      slotMenuDao.listBySlot.mockResolvedValueOnce([
        { id: 21, slotId: 10, sourceMenuId: 1, name: 'Alpine', content: '<p>Modified</p>', position: 0 },
        { id: 22, slotId: 10, sourceMenuId: null, name: 'Alpine', content: '<p>Other</p>', position: 1 },
      ]);

      const view = await service.listSlotMenus(10);
      expect(view.menus[0]).toMatchObject({ id: 21, variant: true, displayName: 'Alpine · version 21' });
      expect(view.menus[1]).toMatchObject({ id: 22, variant: true, displayName: 'Alpine · version 22' });
    });

    it('throws MENU_CONFLICT on duplicate name or mismatched content against existing template/copy', async () => {
      slotMenuDao.findActiveSlot.mockResolvedValue({
        id: 10,
        date: '2027-06-12',
        start_time: '12:00',
        end_time: '13:00',
        status: 'available',
        mealId: 2,
        meal: 'lunch',
      });
      menuService.findByName.mockResolvedValueOnce({ id: 1, name: 'Alpine', content: '<p>Stew</p>' });

      await expect(
        service.addSlotMenu(10, { name: 'Alpine', content: '<p>Different</p>' })
      ).rejects.toBeInstanceOf(ConflictError);
    });
  });

  describe('publicMenusByDate grouping and filtering', () => {
    it('filters out non-available slots and groups menus per slotId', async () => {
      slotMenuDao.listActiveSlotsByDate.mockResolvedValueOnce([
        { id: 1, date: '2027-06-12', start_time: '12:00', end_time: '13:00', status: 'available', mealId: 2, meal: 'lunch' },
        { id: 2, date: '2027-06-12', start_time: '14:00', end_time: '15:00', status: 'off', mealId: 2, meal: 'lunch' },
      ]);
      slotMenuDao.listBySlotIds.mockResolvedValueOnce([
        { id: 101, slotId: 1, sourceMenuId: null, name: 'M1', content: 'C1', position: 0 },
      ]);

      const result = await service.publicMenusByDate({ date: '2027-06-12', meal: 'lunch' });
      expect(result).toEqual({
        date: '2027-06-12',
        meal: 'lunch',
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