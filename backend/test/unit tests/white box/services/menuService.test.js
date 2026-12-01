import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMenuService } from '../../../../src/services/menuService.js';
import { ConflictError, NotFoundError, ValidationError } from '../../../../src/errors/AppError.js';

const LUNCH = { id: 2, mealType: 'lunch' };
const TEMPLATE = { id: 7, mealId: 2, meal: 'lunch', name: 'Alpine', content: '<p>Stew</p>' };
const uniqueError = () => Object.assign(new Error('duplicate'), { code: '23505', constraint: 'menus_meal_id_name_key' });

describe('menuService (library) - White-Box Unit Tests', () => {
  let menuDao;
  let mealDao;
  let tx;
  let db;
  let service;

  beforeEach(() => {
    tx = { query: vi.fn() };
    db = { transaction: vi.fn(async (fn) => fn(tx)) };
    menuDao = {
      createMenu: vi.fn(async (_tx, input) => ({ id: 10, ...input })),
      findById: vi.fn(),
      findByMealAndName: vi.fn().mockResolvedValue(null),
      hasConflictingSlotName: vi.fn().mockResolvedValue(false),
      updateMenu: vi.fn(async (_tx, id, input) => ({ id, ...input })),
      listByMeal: vi.fn().mockResolvedValue(['lunch menus']),
      listAll: vi.fn().mockResolvedValue(['all menus']),
      deleteMenu: vi.fn().mockResolvedValue(true),
    };
    mealDao = {
      findById: vi.fn(async (id) => (id === 2 ? LUNCH : null)),
      findByType: vi.fn(async (type) => (type === 'lunch' ? LUNCH : null)),
    };
    service = createMenuService({ menuDao, mealDao, db });
  });

  describe('resolveMeal', () => {
    it('accepts a meal id (number or digits) or a meal type in any case', async () => {
      await expect(service.resolveMeal(2)).resolves.toBe(LUNCH);
      await expect(service.resolveMeal('2')).resolves.toBe(LUNCH);
      await expect(service.resolveMeal('LUNCH')).resolves.toBe(LUNCH);
    });

    it('rejects missing or invalid meals and reports unknown ones as 404', async () => {
      await expect(service.resolveMeal(undefined)).rejects.toBeInstanceOf(ValidationError);
      await expect(service.resolveMeal('brunch')).rejects.toBeInstanceOf(ValidationError);
      await expect(service.resolveMeal({})).rejects.toBeInstanceOf(ValidationError);
      await expect(service.resolveMeal(99)).rejects.toMatchObject({ code: 'MEAL_NOT_FOUND' });
      mealDao.findByType.mockResolvedValueOnce(null);
      await expect(service.resolveMeal('dinner')).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('createMenu', () => {
    it('validates, resolves the meal and creates the template in a transaction', async () => {
      const created = await service.createMenu({ meal: 'lunch', name: ' Alpine ', content: '<p onclick="x">Stew</p>' });
      expect(menuDao.createMenu).toHaveBeenCalledWith(tx, { mealId: 2, name: 'Alpine', content: '<p>Stew</p>' });
      expect(created.id).toBe(10);
      await service.createMenu({ mealId: 2, name: 'B', content: 'x' });
      expect(menuDao.createMenu).toHaveBeenLastCalledWith(tx, { mealId: 2, name: 'B', content: 'x' });
    });

    it('returns 409 when the name exists, also when the insert loses a race', async () => {
      menuDao.findByMealAndName.mockResolvedValueOnce(TEMPLATE);
      await expect(service.createMenu({ meal: 'lunch', name: 'Alpine', content: 'x' })).rejects.toMatchObject({ code: 'MENU_CONFLICT' });

      menuDao.createMenu.mockRejectedValueOnce(uniqueError());
      await expect(service.createMenu({ meal: 'lunch', name: 'Alpine', content: 'x' })).rejects.toBeInstanceOf(ConflictError);

      const other = new Error('boom');
      menuDao.createMenu.mockRejectedValueOnce(other);
      await expect(service.createMenu({ meal: 'lunch', name: 'Alpine', content: 'x' })).rejects.toBe(other);
    });

    it('rejects invalid input before touching the database', async () => {
      await expect(service.createMenu()).rejects.toBeInstanceOf(ValidationError);
      expect(mealDao.findById).not.toHaveBeenCalled();
    });
  });

  describe('updateMenu', () => {
    it('keeps fields that are not sent and only touches the template', async () => {
      menuDao.findById.mockResolvedValue(TEMPLATE);
      const updated = await service.updateMenu('7', { content: '<p>Beef</p>' });
      expect(menuDao.updateMenu).toHaveBeenCalledWith(tx, 7, { name: 'Alpine', content: '<p>Beef</p>' });
      expect(updated).toMatchObject({ id: 7, name: 'Alpine' });

      await service.updateMenu(7, { name: 'Renamed' });
      expect(menuDao.findByMealAndName).toHaveBeenCalledWith(tx, 2, 'Renamed');
      expect(menuDao.updateMenu).toHaveBeenLastCalledWith(tx, 7, { name: 'Renamed', content: '<p>Stew</p>' });

      await service.updateMenu(7);
      expect(menuDao.updateMenu).toHaveBeenLastCalledWith(tx, 7, { name: 'Alpine', content: '<p>Stew</p>' });
    });

    it('returns 409 on a rename clash, but not when the clash is the same menu', async () => {
      menuDao.findById.mockResolvedValue(TEMPLATE);
      menuDao.findByMealAndName.mockResolvedValueOnce({ id: 8 });
      await expect(service.updateMenu(7, { name: 'Taken' })).rejects.toMatchObject({ code: 'MENU_CONFLICT' });

      menuDao.findByMealAndName.mockResolvedValueOnce({ id: 7 });
      await expect(service.updateMenu(7, { name: 'Same row' })).resolves.toBeTruthy();

      menuDao.updateMenu.mockRejectedValueOnce(uniqueError());
      await expect(service.updateMenu(7, { name: 'Raced' })).rejects.toBeInstanceOf(ConflictError);
    });

    it('validates the id and reports a missing menu', async () => {
      await expect(service.updateMenu('abc', {})).rejects.toBeInstanceOf(ValidationError);
      menuDao.findById.mockResolvedValue(null);
      await expect(service.updateMenu(7, {})).rejects.toMatchObject({ code: 'MENU_NOT_FOUND' });
    });
  });

  describe('getMenuById, listMenus, getMenuOrThrow', () => {
    it('reads one template or 404', async () => {
      menuDao.findById.mockResolvedValueOnce(TEMPLATE);
      await expect(service.getMenuById('7')).resolves.toBe(TEMPLATE);
      await expect(service.getMenuById('0')).rejects.toBeInstanceOf(ValidationError);
      menuDao.findById.mockResolvedValueOnce(null);
      await expect(service.getMenuById(7)).rejects.toBeInstanceOf(NotFoundError);
    });

    it('uses the given executor when one is passed', async () => {
      menuDao.findById.mockResolvedValueOnce(TEMPLATE);
      await service.getMenuOrThrow(7, tx);
      expect(menuDao.findById).toHaveBeenCalledWith(tx, 7);
    });

    it('lists all templates or those of one meal', async () => {
      await expect(service.listMenus()).resolves.toEqual(['all menus']);
      await expect(service.listMenus({ meal: '' })).resolves.toEqual(['all menus']);
      await expect(service.listMenus({ meal: 'lunch' })).resolves.toEqual(['lunch menus']);
      await expect(service.listMenus({ mealId: '2' })).resolves.toEqual(['lunch menus']);
      expect(menuDao.listByMeal).toHaveBeenCalledWith(2);
    });

    it('parseMenuId names the field it validates', () => {
      expect(service.parseMenuId('3')).toBe(3);
      try {
        service.parseMenuId('x', 'sourceMenuId');
      } catch (err) {
        expect(err.details[0].field).toBe('sourceMenuId');
      }
    });
  });

  describe('deleteMenu', () => {
    it('always deletes (slots keep their copies) and 404s on a missing menu', async () => {
      await expect(service.deleteMenu('7')).resolves.toBeUndefined();
      expect(menuDao.deleteMenu).toHaveBeenCalledWith(tx, 7);
      menuDao.deleteMenu.mockResolvedValueOnce(false);
      await expect(service.deleteMenu(7)).rejects.toMatchObject({ code: 'MENU_NOT_FOUND' });
      await expect(service.deleteMenu('x')).rejects.toBeInstanceOf(ValidationError);
    });
  });

  describe('saveAsTemplate', () => {
    it('rejects duplicate names instead of silently suffixing them', async () => {
      menuDao.findByMealAndName.mockResolvedValueOnce({ id: 1 });
      await expect(service.saveAsTemplate(tx, { mealId: 2, name: 'Alpine', content: 'x' })).rejects.toMatchObject({code:'MENU_CONFLICT'});
      expect(menuDao.createMenu).not.toHaveBeenCalled();
    });

    it('preserves the explicitly chosen unique name', async () => {
      menuDao.findByMealAndName.mockResolvedValueOnce(null);
      const saved = await service.saveAsTemplate(tx, { mealId: 2, name: 'Alpine special', content: 'x' });
      expect(saved.name).toBe('Alpine special');
    });

    it('maps a lost race to 409', async () => {
      menuDao.createMenu.mockRejectedValueOnce(uniqueError());
      await expect(service.saveAsTemplate(tx, { mealId: 2, name: 'A', content: 'x' })).rejects.toBeInstanceOf(ConflictError);
    });
  });

  it('rejects when hasConflictingSlotName returns true on createMenu', async () => {
      menuDao.hasConflictingSlotName.mockResolvedValueOnce(true);

      await expect(
        service.createMenu({ meal: 'lunch', name: 'Alpine', content: 'New text' })
      ).rejects.toMatchObject({ code: 'MENU_CONFLICT' });

      expect(menuDao.hasConflictingSlotName).toHaveBeenCalledWith(tx, 2, 'Alpine', 'New text');
      expect(menuDao.createMenu).not.toHaveBeenCalled();
    });

    it('checks hasConflictingSlotName when renaming with different normalized name, and delegates findByName', async () => {
      menuDao.findById.mockResolvedValue(TEMPLATE);
      menuDao.hasConflictingSlotName.mockResolvedValueOnce(true);

      await expect(
        service.updateMenu(7, { name: 'New Name', content: 'Updated' })
      ).rejects.toMatchObject({ code: 'MENU_CONFLICT' });

      expect(menuDao.hasConflictingSlotName).toHaveBeenCalledWith(tx, 2, 'New Name', 'Updated');

      menuDao.findByMealAndName.mockResolvedValueOnce(TEMPLATE);
      await expect(service.findByName(tx, 2, 'Alpine')).resolves.toBe(TEMPLATE);
      expect(menuDao.findByMealAndName).toHaveBeenCalledWith(tx, 2, 'Alpine');
    });

    it('rejects saveAsTemplate when hasConflictingSlotName returns true', async () => {
      menuDao.hasConflictingSlotName.mockResolvedValueOnce(true);

      await expect(
        service.saveAsTemplate(tx, { mealId: 2, name: 'Alpine', content: 'Variant' })
      ).rejects.toMatchObject({ code: 'MENU_CONFLICT' });

      expect(menuDao.createMenu).not.toHaveBeenCalled();
    });
    
});
