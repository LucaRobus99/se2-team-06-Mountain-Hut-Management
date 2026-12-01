import { createExecutorOf } from './executor.js';

const NOW_UTC = `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const SLOT_MENU_COLUMNS = `id, slot_id AS "slotId", source_menu_id AS "sourceMenuId", name, content,
  position, updated_at AS "updatedAt"`;

/**
 * MH-10: menus served in a slot. Each row is the slot's own copy, so editing
 * or removing it never affects another slot or the library template.
 */
export function createSlotMenuDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    /**
     * Active (not archived) slot with its meal. `forUpdate` locks the slot row
     * so the "has it started?" check and the write happen atomically.
     */
    async findActiveSlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [slotId, { forUpdate = false } = {}] = a;
      const { rows } = await exec.query(
        `SELECT s.id, s.date, s.start_time, s.end_time, s.status, s.meal_id AS "mealId", m.meal_type AS meal
         FROM slots s
         JOIN meals m ON m.id = s.meal_id
         WHERE s.id = $1 AND s.archived_at IS NULL
         ${forUpdate ? 'FOR UPDATE OF s' : ''}`,
        [slotId]
      );
      return rows[0] ?? null;
    },

    /** Active slots of one day (optionally one meal), ordered by start time. */
    async listActiveSlotsByDate(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [date, mealType] = a;
      const params = mealType ? [date, mealType] : [date];
      const { rows } = await exec.query(
        `SELECT s.id, s.date, s.start_time, s.end_time, s.status, s.meal_id AS "mealId", m.meal_type AS meal
         FROM slots s
         JOIN meals m ON m.id = s.meal_id
         WHERE s.date = $1 AND s.archived_at IS NULL ${mealType ? 'AND m.meal_type = $2' : ''}
         ORDER BY s.start_time, s.id`,
        params
      );
      return rows;
    },

    async listBySlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT ${SLOT_MENU_COLUMNS} FROM slot_menus WHERE slot_id = $1 ORDER BY position, id`,
        [a[0]]
      );
      return rows;
    },

    async listBySlotIds(...args) {
      const { db: exec, args: a } = executorOf(args);
      const slotIds = a[0];
      if (slotIds.length === 0) return [];
      const { rows } = await exec.query(
        `SELECT ${SLOT_MENU_COLUMNS} FROM slot_menus WHERE slot_id = ANY($1::int[]) ORDER BY slot_id, position, id`,
        [slotIds]
      );
      return rows;
    },

    /** All copies sharing a name, including historical copies. */
    async listByMealAndName(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [mealId, name] = a;
      const { rows } = await exec.query(
        `SELECT sm.id, sm.slot_id AS "slotId", sm.name, sm.content, sm.source_menu_id AS "sourceMenuId"
         FROM slot_menus sm JOIN slots s ON s.id = sm.slot_id
         WHERE s.meal_id = $1 AND lower(btrim(sm.name)) = lower(btrim($2))`, [mealId, name]);
      return rows;
    },

    /** A slot menu only when it belongs to that slot. */
    async findInSlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [slotId, slotMenuId] = a;
      const { rows } = await exec.query(
        `SELECT ${SLOT_MENU_COLUMNS} FROM slot_menus WHERE id = $1 AND slot_id = $2`,
        [slotMenuId, slotId]
      );
      return rows[0] ?? null;
    },

    /** Any slot menu (past slots included) with the meal of its slot, for reuse. */
    async findWithMeal(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT sm.source_menu_id AS "sourceMenuId", sm.name, sm.content, s.meal_id AS "mealId", m.meal_type AS meal
         FROM slot_menus sm
         JOIN slots s ON s.id = sm.slot_id
         JOIN meals m ON m.id = s.meal_id
         WHERE sm.id = $1`,
        [a[0]]
      );
      return rows[0] ?? null;
    },

    /** Appends the copy after the slot's existing menus. */
    async create(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [slotId, { sourceMenuId = null, name, content }] = a;
      const { rows } = await exec.query(
        `INSERT INTO slot_menus (slot_id, source_menu_id, name, content, position, updated_at)
         VALUES ($1, $2, $3, $4,
                 (SELECT COALESCE(MAX(position) + 1, 0) FROM slot_menus WHERE slot_id = $1),
                 ${NOW_UTC})
         RETURNING ${SLOT_MENU_COLUMNS}`,
        [slotId, sourceMenuId, name, content]
      );
      return rows[0];
    },

    async update(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [slotMenuId, { name, content }] = a;
      const { rows } = await exec.query(
        `UPDATE slot_menus SET name = $2, content = $3, updated_at = ${NOW_UTC}
         WHERE id = $1
         RETURNING ${SLOT_MENU_COLUMNS}`,
        [slotMenuId, name, content]
      );
      return rows[0] ?? null;
    },

    /** Links the copy to the template it was saved as. */
    async setSource(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [slotMenuId, sourceMenuId] = a;
      const { rows } = await exec.query(
        `UPDATE slot_menus SET source_menu_id = $2 WHERE id = $1 RETURNING ${SLOT_MENU_COLUMNS}`,
        [slotMenuId, sourceMenuId]
      );
      return rows[0] ?? null;
    },

    async delete(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rowCount } = await exec.query('DELETE FROM slot_menus WHERE id = $1', [a[0]]);
      return rowCount > 0;
    },
  };
}
