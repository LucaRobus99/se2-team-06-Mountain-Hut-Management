import { ConflictError, NotFoundError, UnprocessableEntityError } from '../errors/AppError.js';
import { validateMenuInput } from './menuValidation.js';
import { MEAL_TYPES } from './menuService.js';
import { isInPast } from '../utils/hutTime.js';
import {
  EXPECTED,
  invalid,
  invalidFields,
  isMissing,
  isValidDate,
  parsePositiveInt,
  required,
  unknown,
} from '../utils/validation.js';

const CREATE_FIELDS = new Set(['sourceMenuId', 'fromSlotMenuId', 'name', 'content', 'saveAsTemplate']);
const UPDATE_FIELDS = new Set(['name', 'content', 'saveAsTemplate']);

function toPublicMenu(row) {
  return { id: row.id, sourceMenuId: row.sourceMenuId, name: row.name, content: row.content, position: row.position };
}

/** What hikers see: the slot and the menus it serves. */
function toPublicSlotView(slot, menus) {
  return {
    slotId: slot.id,
    date: slot.date,
    startTime: slot.start_time,
    endTime: slot.end_time,
    meal: slot.meal,
    menus,
  };
}

/** Staff view: also the slot status and whether its menus can still change. */
function toStaffSlotView(slot, menus, { timeZone, now }) {
  return {
    ...toPublicSlotView(slot, menus),
    status: slot.status,
    editable: !isInPast(slot.date, slot.start_time, { timeZone, now }),
  };
}

/** Hikers only see slots the hut actually serves (not switched off). */
const isServed = (slot) => slot.status === 'available';

/**
 * MH-10: a slot serves at most one menu (0..1). It is the slot's own copy:
 * - editing it changes only this slot, never other slots or the template;
 * - add / edit / remove is refused once the slot has started, so past slots
 *   keep the menus they served;
 * - a slot may be left with no menu; adding a second one is refused.
 */
export function createSlotMenuService({ slotMenuDao, menuService, db, timeZone, now = () => new Date() }) {
  function parseIds(slotIdRaw, slotMenuIdRaw) {
    const details = [];
    const slotId = parsePositiveInt(slotIdRaw);
    if (slotId === null) details.push(invalid('slotId', EXPECTED.positiveInt));
    let slotMenuId;
    if (slotMenuIdRaw !== undefined) {
      slotMenuId = parsePositiveInt(slotMenuIdRaw);
      if (slotMenuId === null) details.push(invalid('slotMenuId', EXPECTED.positiveInt));
    }
    if (details.length > 0) throw invalidFields(details);
    return { slotId, slotMenuId };
  }

  function checkBody(body, allowed) {
    if (body === null || typeof body !== 'object' || Array.isArray(body)) {
      throw invalidFields([invalid('body', EXPECTED.object)]);
    }
    const details = Object.keys(body).filter((key) => !allowed.has(key)).map(unknown);
    if (body.saveAsTemplate !== undefined && typeof body.saveAsTemplate !== 'boolean') {
      details.push(invalid('saveAsTemplate', 'a boolean'));
    }
    if (details.length > 0) throw invalidFields(details);
  }

  /** Locks the slot row and refuses changes once the slot has started. */
  async function lockEditableSlot(tx, slotId) {
    const slot = await slotMenuDao.findActiveSlot(tx, slotId, { forUpdate: true });
    if (!slot) throw new NotFoundError('Slot not found.', 'SLOT_NOT_FOUND');
    if (isInPast(slot.date, slot.start_time, { timeZone, now: now() })) {
      throw new UnprocessableEntityError(
        'This slot has already started; its menus can no longer be changed.',
        'SLOT_STARTED'
      );
    }
    return slot;
  }

  async function getSlotMenuOrThrow(tx, slotId, slotMenuId) {
    const row = await slotMenuDao.findInSlot(tx, slotId, slotMenuId);
    if (!row) throw new NotFoundError('Menu not found in this slot.', 'SLOT_MENU_NOT_FOUND');
    return row;
  }

  /**
   * Pure variant computation for a set of slot-menu rows against a pre-loaded
   * template map (`id -> template`). `variant` marks a copy that differs from
   * the library template it came from; the link is the template id.
   */
  function describeWithTemplates(rows, templates) {
    return rows.map((row) => {
      const source = templates.get(row.sourceMenuId);
      const variant = Boolean(source && (source.content !== row.content || source.name !== row.name));
      return { ...toPublicMenu(row), ...(variant ? { variant: true } : {}) };
    });
  }

  /**
   * Marks a copy that differs from the library template it came from
   * (`variant: true`), so staff can tell a customized copy apart. The link is
   * the template id. Copies in different slots may share the same name.
   */
  async function describeCopies(rows, mealId) {
    if (!rows.length) return [];
    const templates = new Map((await menuService.listMenus({ mealId })).map((t) => [t.id, t]));
    return describeWithTemplates(rows, templates);
  }

  /**
   * A slot serves at most one menu. On add, the slot must be empty; on update,
   * the menu being edited is passed as `exceptId` and excluded (there is no
   * other menu in the slot, so this only ever fires on a stray second copy).
   */
  async function ensureSingleSlotMenu(tx, slotId, exceptId) {
    // Read via the slot row lock already held by lockEditableSlot; matches the
    // service's other listBySlot reads (no transaction argument).
    const menus = await slotMenuDao.listBySlot(slotId);
    if (menus.some(menu => menu.id !== exceptId)) {
      throw new ConflictError(
        'This slot already has a menu. Remove it before assigning a new one.',
        'SLOT_MENU_LIMIT'
      );
    }
  }

  async function findSlotWithMenus(slotIdRaw) {
    const { slotId } = parseIds(slotIdRaw);
    const slot = await slotMenuDao.findActiveSlot(slotId);
    if (!slot) throw new NotFoundError('Slot not found.', 'SLOT_NOT_FOUND');
    const menus = await describeCopies(await slotMenuDao.listBySlot(slotId), slot.mealId);
    return { slot, menus };
  }

  /** The copy's starting point: a library template or another slot's menu. */
  async function resolveSource(tx, slot, { sourceMenuId, fromSlotMenuId }) {
    let source;
    if (sourceMenuId !== null) {
      const template = await menuService.getMenuOrThrow(sourceMenuId, tx);
      source = {
        meal: template.meal,
        mealId: template.mealId,
        sourceMenuId: template.id,
        name: template.name,
        content: template.content,
      };
    } else {
      source = await slotMenuDao.findWithMeal(tx, fromSlotMenuId);
      if (!source) throw new NotFoundError('Slot menu to reuse not found.', 'SLOT_MENU_NOT_FOUND');
    }
    if (source.mealId !== slot.mealId) {
      throw new UnprocessableEntityError(
        `This menu is for ${source.meal}, but the slot serves ${slot.meal}.`,
        'MEAL_MISMATCH'
      );
    }
    return source;
  }

  return {
    /** GET /api/slots/:slotId/menus (staff): also switched-off slots. */
    async listSlotMenus(slotIdRaw) {
      const { slot, menus } = await findSlotWithMenus(slotIdRaw);
      return toStaffSlotView(slot, menus, { timeZone, now: now() });
    },

    /** GET /api/availability/:slotId/menus (public): a switched-off slot is not served, so 404. */
    async publicSlotMenus(slotIdRaw) {
      const { slot, menus } = await findSlotWithMenus(slotIdRaw);
      if (!isServed(slot)) throw new NotFoundError('Slot not found.', 'SLOT_NOT_FOUND');
      return toPublicSlotView(slot, menus);
    },

    /**
     * POST /api/slots/:slotId/menus
     * - `{ sourceMenuId }` copies a library template, `{ fromSlotMenuId }` a
     *   menu served in another slot, past ones included (same meal as the
     *   slot); `name` / `content` may change the copy ("reuse and change").
     * - `{ name, content }` adds a one-off menu.
     * - `saveAsTemplate: true` also stores the result in the library.
     */
    async addSlotMenu(slotIdRaw, body) {
      const { slotId } = parseIds(slotIdRaw);
      checkBody(body, CREATE_FIELDS);

      let sourceMenuId = null;
      let fromSlotMenuId = null;
      if (!isMissing(body.sourceMenuId) && !isMissing(body.fromSlotMenuId)) {
        throw invalidFields([invalid('fromSlotMenuId', 'omitted when sourceMenuId is given')]);
      }
      if (!isMissing(body.sourceMenuId)) {
        sourceMenuId = menuService.parseMenuId(body.sourceMenuId, 'sourceMenuId');
      } else if (!isMissing(body.fromSlotMenuId)) {
        fromSlotMenuId = parsePositiveInt(body.fromSlotMenuId);
        if (fromSlotMenuId === null) throw invalidFields([invalid('fromSlotMenuId', EXPECTED.positiveInt)]);
      } else {
        const details = [];
        if (body.name === undefined) details.push(required('name'));
        if (body.content === undefined) details.push(required('content'));
        if (details.length > 0) throw invalidFields(details);
      }

      return db.transaction(async (tx) => {
        const slot = await lockEditableSlot(tx, slotId);
        let name = body.name;
        let content = body.content;

        if (sourceMenuId !== null || fromSlotMenuId !== null) {
          const source = await resolveSource(tx, slot, { sourceMenuId, fromSlotMenuId });
          sourceMenuId = source.sourceMenuId;
          name ??= source.name;
          content ??= source.content;
        }

        const validated = validateMenuInput({ name, content });
        await ensureSingleSlotMenu(tx, slotId);
        if (body.saveAsTemplate) {
          const saved = await menuService.saveAsTemplate(tx, { mealId: slot.mealId, ...validated });
          sourceMenuId = saved.id;
        }
        const created = await slotMenuDao.create(tx, slotId, { sourceMenuId, ...validated });
        return toPublicMenu(created);
      });
    },

    /** PUT /api/slots/:slotId/menus/:slotMenuId — changes this slot's copy only. */
    async updateSlotMenu(slotIdRaw, slotMenuIdRaw, body) {
      const { slotId, slotMenuId } = parseIds(slotIdRaw, slotMenuIdRaw);
      checkBody(body, UPDATE_FIELDS);
      if (body.name === undefined && body.content === undefined) {
        throw invalidFields([required('name or content')]);
      }
      const validated = validateMenuInput(body, { partial: true });

      return db.transaction(async (tx) => {
        const slot = await lockEditableSlot(tx, slotId);
        const current = await getSlotMenuOrThrow(tx, slotId, slotMenuId);
        const name = validated.name ?? current.name;
        const content = validated.content ?? current.content;

        await ensureSingleSlotMenu(tx, slotId, slotMenuId);
        // Validate the reusable name before updating the assigned copy.
        const saved = body.saveAsTemplate
          ? await menuService.saveAsTemplate(tx, { mealId: slot.mealId, name, content }) : null;
        let updated = await slotMenuDao.update(tx, slotMenuId, { name, content });
        if (saved) updated = await slotMenuDao.setSource(tx, slotMenuId, saved.id);
        return toPublicMenu(updated);
      });
    },

    /** DELETE /api/slots/:slotId/menus/:slotMenuId — a slot may end up with no menu. */
    async removeSlotMenu(slotIdRaw, slotMenuIdRaw) {
      const { slotId, slotMenuId } = parseIds(slotIdRaw, slotMenuIdRaw);
      await db.transaction(async (tx) => {
        await lockEditableSlot(tx, slotId);
        await getSlotMenuOrThrow(tx, slotId, slotMenuId);
        await slotMenuDao.delete(tx, slotMenuId);
      });
    },

    /** GET /api/availability/menus?date=…&meal=… (public, read-only). */
    async publicMenusByDate(query = {}) {
      const details = [];
      const { date, meal } = query;
      if (isMissing(date)) details.push(required('date'));
      else if (!isValidDate(date)) details.push(invalid('date', EXPECTED.date));
      if (!isMissing(meal) && !MEAL_TYPES.includes(meal)) {
        details.push(invalid('meal', `one of ${MEAL_TYPES.join(', ')}`));
      }
      if (details.length > 0) throw invalidFields(details);

      const slots = (await slotMenuDao.listActiveSlotsByDate(date, isMissing(meal) ? null : meal)).filter(isServed);
      const rows = await slotMenuDao.listBySlotIds(slots.map((s) => s.id));
      const bySlot = new Map(slots.map((s) => [s.id, []]));
      for (const row of rows) bySlot.get(row.slotId)?.push(row);

      // Load each meal's template set once, then mark variants for every slot.
      const templatesByMeal = new Map();
      await Promise.all([...new Set(slots.map((s) => s.mealId))].map(async (mealId) => {
        templatesByMeal.set(mealId, new Map((await menuService.listMenus({ mealId })).map((t) => [t.id, t])));
      }));

      return {
        date,
        meal: isMissing(meal) ? null : meal,
        slots: slots.map((slot) => toPublicSlotView(slot, describeWithTemplates(bySlot.get(slot.id), templatesByMeal.get(slot.mealId)))),
      };
    },
  };
}
