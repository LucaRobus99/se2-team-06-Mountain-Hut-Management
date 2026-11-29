import { ConflictError, NotFoundError } from '../errors/AppError.js';
import { isUniqueMenuNameViolation } from '../db/errors.js';
import { validateMenuInput, MAX_MENU_NAME_LENGTH } from './menuValidation.js';
import { EXPECTED, invalid, invalidFields, isMissing, parsePositiveInt, required } from '../utils/validation.js';

export const MEAL_TYPES = ['breakfast', 'lunch', 'aperitivo', 'dinner'];

function menuNameConflict() {
  return new ConflictError('A menu with this name already exists for this meal.', 'MENU_CONFLICT');
}

/** Turns a lost race on UNIQUE (meal_id, name) into the same 409 as the pre-check. */
async function mapNameConflict(fn) {
  try {
    return await fn();
  } catch (err) {
    if (isUniqueMenuNameViolation(err)) throw menuNameConflict();
    throw err;
  }
}

/**
 * MH-10 menu library (templates). Editing or deleting a template never
 * changes a slot: slots hold their own copies (see slotMenuService).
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

  /**
   * A template saved from a slot must not shadow an existing menu of the same
   * meal: "Base" → "Base (2)" → "Base (3)" …
   */
  async function uniqueMenuName(exec, mealId, baseName) {
    let candidate = baseName;
    for (let n = 2; await menuDao.findByMealAndName(exec, mealId, candidate); n += 1) {
      const suffix = ` (${n})`;
      candidate = baseName.slice(0, MAX_MENU_NAME_LENGTH - suffix.length) + suffix;
    }
    return candidate;
  }

  return {
    resolveMeal,
    getMenuOrThrow,
    parseMenuId,

    async createMenu(rawInput = {}) {
      const validated = validateMenuInput(rawInput);
      const meal = await resolveMeal(rawInput.mealId ?? rawInput.meal);
      if (await menuDao.findByMealAndName(meal.id, validated.name)) throw menuNameConflict();
      return mapNameConflict(() => db.transaction((tx) => menuDao.createMenu(tx, {
        mealId: meal.id,
        name: validated.name,
        content: validated.content,
      })));
    },

    /** Changes the template only; slot copies made earlier are untouched. */
    async updateMenu(menuIdRaw, rawInput = {}) {
      const menuId = parseMenuId(menuIdRaw);
      const existing = await getMenuOrThrow(menuId);
      const validated = validateMenuInput(rawInput, { partial: true });
      const name = validated.name ?? existing.name;
      const content = validated.content ?? existing.content;

      if (name !== existing.name) {
        const clash = await menuDao.findByMealAndName(existing.mealId, name);
        if (clash && clash.id !== menuId) throw menuNameConflict();
      }
      return mapNameConflict(() => db.transaction((tx) => menuDao.updateMenu(tx, menuId, { name, content })));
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

    /** Saves a slot menu as a new template (name made unique for the meal). */
    async saveAsTemplate(tx, { mealId, name, content }) {
      const uniqueName = await uniqueMenuName(tx, mealId, name);
      return mapNameConflict(() => menuDao.createMenu(tx, { mealId, name: uniqueName, content }));
    },
  };
}
