import { NotFoundError } from '../errors/AppError.js';
import { validateMenuInput } from './menuValidation.js';
import { EXPECTED, invalid, invalidFields, isMissing, parsePositiveInt, required } from '../utils/validation.js';

export const MEAL_TYPES = ['breakfast', 'lunch', 'aperitivo', 'dinner'];

/**
 * MH-10 menu library (templates). Editing or deleting a template never
 * changes a slot: slots hold their own copies (see slotMenuService).
 * Names are free text and may repeat: a menu is identified by its id only.
 */
export function createMenuService({ menuDao, mealDao, db }) {
  function parseMenuId(raw, field = 'menuId') {
    const id = parsePositiveInt(raw);
    if (id === null) throw invalidFields([invalid(field, EXPECTED.positiveInt)]);
    return id;
  }

  /** Accepts a meal id (number or digits) or a meal type ("lunch"). */
  async function resolveMeal(mealInput, field = 'meal') {
    if (isMissing(mealInput)) {
      throw invalidFields([required(field)]);
    }
    const mealId = parsePositiveInt(mealInput);
    let meal = null;
    if (mealId !== null) {
      meal = await mealDao.findById(mealId);
    } else if (typeof mealInput === 'string' && MEAL_TYPES.includes(mealInput.toLowerCase())) {
      meal = await mealDao.findByType(mealInput.toLowerCase());
    } else {
      throw invalidFields([invalid(field, `a meal id or one of ${MEAL_TYPES.join(', ')}`)]);
    }
    if (!meal) throw new NotFoundError('Meal not found.', 'MEAL_NOT_FOUND');
    return meal;
  }

  async function getMenuOrThrow(menuId, exec) {
    const menu = exec ? await menuDao.findById(exec, menuId) : await menuDao.findById(menuId);
    if (!menu) throw new NotFoundError('Menu not found.', 'MENU_NOT_FOUND');
    return menu;
  }

  return {
    resolveMeal,
    getMenuOrThrow,
    parseMenuId,

    async createMenu(rawInput = {}) {
      const validated = validateMenuInput(rawInput);
      const meal = await resolveMeal(rawInput.mealId ?? rawInput.meal);
      return db.transaction((tx) => menuDao.createMenu(tx, { mealId: meal.id, ...validated }));
    },

    /** Changes the template only; slot copies made earlier are untouched. */
    async updateMenu(menuIdRaw, rawInput = {}) {
      const menuId = parseMenuId(menuIdRaw);
      const validated = validateMenuInput(rawInput, { partial: true });
      return db.transaction(async (tx) => {
        const existing = await getMenuOrThrow(menuId, tx);
        const name = validated.name ?? existing.name;
        const content = validated.content ?? existing.content;
        return menuDao.updateMenu(tx, menuId, { name, content });
      });
    },

    async getMenuById(menuIdRaw) {
      return getMenuOrThrow(parseMenuId(menuIdRaw));
    },

    async listMenus(query = {}) {
      const mealQuery = query.mealId ?? query.meal;
      if (isMissing(mealQuery)) return menuDao.listAll();
      const meal = await resolveMeal(mealQuery);
      return menuDao.listByMeal(meal.id);
    },

    /** Always allowed: slots keep their own copy, past slots stay as served. */
    async deleteMenu(menuIdRaw) {
      const menuId = parseMenuId(menuIdRaw);
      const deleted = await db.transaction((tx) => menuDao.deleteMenu(tx, menuId));
      if (!deleted) throw new NotFoundError('Menu not found.', 'MENU_NOT_FOUND');
    },

    /** Stores a slot menu in the library as a new template (always a new id). */
    async saveAsTemplate(tx, { mealId, name, content }) {
      return menuDao.createMenu(tx, { mealId, name, content });
    },
  };
}
