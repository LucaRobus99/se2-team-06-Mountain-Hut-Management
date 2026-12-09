import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createMenuService } from '../../../../src/services/menuService.js';
import { NotFoundError, ValidationError } from '../../../../src/errors/AppError.js';

const LUNCH = { id: 2, mealType: 'lunch' };
const TEMPLATE = { id: 7, mealId: 2, meal: 'lunch', name: 'Alpine', content: '<p>Stew</p>' };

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
      updateMenu: vi.fn(async (_tx, id, input) => ({ id, ...input })),
      listByMeal: vi.fn().mockResolvedValue(['lunch menus']),
      listAll: vi.fn().mockImplementation(async (...args) => args.length ? [] : ['all menus']),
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

    it('rejects missing or invalid meals with the requested field name and reports unknown ones as 404', async () => {
      await expect(service.resolveMeal(undefined, 'mealType')).rejects.toMatchObject({
        details: [{ field: 'mealType', rule: 'required' }],
      });
      await expect(service.resolveMeal('brunch', 'mealType')).rejects.toMatchObject({
        details: [{ field: 'mealType', rule: 'invalid' }],
      });
      await expect(service.resolveMeal({})).rejects.toBeInstanceOf(ValidationError);
      await expect(service.resolveMeal(99)).rejects.toMatchObject({ code: 'MEAL_NOT_FOUND' });
      mealDao.findByType.mockResolvedValueOnce(null);
      await expect(service.resolveMeal('dinner')).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('createMenu', () => {
    it('validates, resolves the meal and creates the template in a transaction', async () => {
      const created = await service.createMenu({ meal: 'lunch', name: ' Alpine ', content: '<p onclick="x">Stew</p>' });
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(menuDao.createMenu).toHaveBeenCalledWith(tx, { mealId: 2, name: 'Alpine', content: '<p>Stew</p>' });
      expect(created.id).toBe(10);

      await service.createMenu({ mealId: 2, name: 'B', content: 'x' });
      expect(menuDao.createMenu).toHaveBeenLastCalledWith(tx, { mealId: 2, name: 'B', content: 'x' });
    });

    it('rejects repeated names and passes other database errors through', async () => {
      menuDao.listAll.mockResolvedValueOnce([TEMPLATE]);
      await expect(service.createMenu({ meal: 'lunch', name: ' ALPINE ', content: 'x' })).rejects.toMatchObject({ code: 'MENU_CONFLICT' });
      expect(menuDao.createMenu).not.toHaveBeenCalled();

      const other = new Error('boom');
      menuDao.createMenu.mockRejectedValueOnce(other);
      await expect(service.createMenu({ meal: 'lunch', name: 'Alpine', content: 'x' })).rejects.toBe(other);
    });

    it('rejects invalid or unknown meals before opening a transaction', async () => {
      await expect(service.createMenu()).rejects.toBeInstanceOf(ValidationError);
      expect(mealDao.findById).not.toHaveBeenCalled();
      expect(db.transaction).not.toHaveBeenCalled();

      await expect(service.createMenu({ mealId: 999, name: 'Alpine', content: 'Stew' })).rejects.toMatchObject({
        code: 'MEAL_NOT_FOUND',
      });
      expect(db.transaction).not.toHaveBeenCalled();
    });
  });

  describe('updateMenu', () => {
    it('keeps fields that are not sent and only touches the template', async () => {
      menuDao.findById.mockResolvedValue(TEMPLATE);
      const updated = await service.updateMenu('7', { content: '<p>Beef</p>' });
      expect(menuDao.updateMenu).toHaveBeenCalledWith(tx, 7, { name: 'Alpine', content: '<p>Beef</p>' });
      expect(updated).toMatchObject({ id: 7, name: 'Alpine' });

      await service.updateMenu(7, { name: 'Renamed' });
      expect(menuDao.updateMenu).toHaveBeenLastCalledWith(tx, 7, { name: 'Renamed', content: '<p>Stew</p>' });

      await service.updateMenu(7);
      expect(menuDao.updateMenu).toHaveBeenLastCalledWith(tx, 7, { name: 'Alpine', content: '<p>Stew</p>' });
    });

    it('rejects a name already used by another menu', async () => {
      menuDao.findById.mockResolvedValue(TEMPLATE);
      menuDao.listAll.mockResolvedValueOnce([{...TEMPLATE, id: 8, name: 'Taken'}]);
      await expect(service.updateMenu(7, { name: 'Taken' })).rejects.toMatchObject({ code: 'MENU_CONFLICT' });
      expect(menuDao.updateMenu).not.toHaveBeenCalled();
    });

    it('validates the id and reports a missing menu', async () => {
      await expect(service.updateMenu('abc', {})).rejects.toBeInstanceOf(ValidationError);
      expect(db.transaction).not.toHaveBeenCalled();

      menuDao.findById.mockResolvedValue(null);
      await expect(service.updateMenu(7, {})).rejects.toMatchObject({ code: 'MENU_NOT_FOUND' });
    });
  });

  describe('getMenuById, listMenus, getMenuOrThrow', () => {
    it('reads one template or 404', async () => {
      menuDao.findById.mockResolvedValueOnce(TEMPLATE);
      await expect(service.getMenuById('7')).resolves.toBe(TEMPLATE);
      expect(menuDao.findById).toHaveBeenLastCalledWith(7);

      await expect(service.getMenuById('0')).rejects.toBeInstanceOf(ValidationError);

      menuDao.findById.mockResolvedValueOnce(null);
      await expect(service.getMenuById(7)).rejects.toMatchObject({ code: 'MENU_NOT_FOUND' });
    });

    it('uses the given executor when one is passed and throws 404 when absent', async () => {
      menuDao.findById.mockResolvedValueOnce(TEMPLATE);
      await service.getMenuOrThrow(7, tx);
      expect(menuDao.findById).toHaveBeenCalledWith(tx, 7);

      menuDao.findById.mockResolvedValueOnce(null);
      await expect(service.getMenuOrThrow(7, tx)).rejects.toMatchObject({ code: 'MENU_NOT_FOUND' });
    });

    it('lists all templates or those of one meal and validates meal filters', async () => {
      await expect(service.listMenus()).resolves.toEqual(['all menus']);
      await expect(service.listMenus({ meal: '' })).resolves.toEqual(['all menus']);
      await expect(service.listMenus({ meal: 'lunch' })).resolves.toEqual(['lunch menus']);
      await expect(service.listMenus({ mealId: '2' })).resolves.toEqual(['lunch menus']);
      expect(menuDao.listByMeal).toHaveBeenCalledWith(2);

      await expect(service.listMenus({ mealId: 'abc' })).rejects.toBeInstanceOf(ValidationError);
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
    it('rejects saving a customized template under an existing name', async () => {
      menuDao.listAll.mockResolvedValueOnce([TEMPLATE]);
      await expect(service.saveAsTemplate(tx, { mealId: 2, name: 'Alpine', content: 'x' })).rejects.toMatchObject({ code: 'MENU_CONFLICT' });
      expect(menuDao.createMenu).not.toHaveBeenCalled();
    });

    it('preserves the chosen name', async () => {
      const saved = await service.saveAsTemplate(tx, { mealId: 2, name: 'Alpine special', content: 'x' });
      expect(saved.name).toBe('Alpine special');
    });
  });
});