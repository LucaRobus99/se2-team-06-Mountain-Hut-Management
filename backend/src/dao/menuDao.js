import { createExecutorOf } from './executor.js';

const NOW_UTC = `to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;
const MENU_COLUMNS = 'm.id, m.meal_id AS "mealId", me.meal_type AS "meal", m.name, m.content, m.updated_at AS "updatedAt"';

/**
 * MH-10 menu library: reusable templates, one meal each. Slots never reference
 * these rows directly (see slotMenuDao), so nothing here changes a slot.
 */
export function createMenuDao(db) {
  const executorOf = createExecutorOf(db);

  async function selectOne(exec, where, params) {
    const { rows } = await exec.query(
      `SELECT ${MENU_COLUMNS} FROM menus m JOIN meals me ON me.id = m.meal_id WHERE ${where}`,
      params
    );
    return rows[0] ?? null;
  }

  return {
    async createMenu(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { mealId, name, content } = a[0];
      const { rows } = await exec.query(
        `INSERT INTO menus (meal_id, name, content, updated_at)
         VALUES ($1, $2, $3, ${NOW_UTC})
         RETURNING id`,
        [mealId, name, content]
      );
      return selectOne(exec, 'm.id = $1', [rows[0].id]);
    },

    async findById(...args) {
      const { db: exec, args: a } = executorOf(args);
      return selectOne(exec, 'm.id = $1', [a[0]]);
    },

    async findByMealAndName(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [mealId, name] = a;
      return selectOne(exec, 'm.meal_id = $1 AND lower(btrim(m.name)) = lower(btrim($2))', [mealId, name]);
    },

    async hasConflictingSlotName(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [mealId, name, content] = a;
      const { rows } = await exec.query(
        `SELECT 1 FROM slot_menus sm JOIN slots s ON s.id = sm.slot_id
         WHERE s.meal_id = $1 AND lower(btrim(sm.name)) = lower(btrim($2))
           AND sm.content <> $3 LIMIT 1`, [mealId, name, content]);
      return rows.length > 0;
    },

    async updateMenu(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [id, { name, content }] = a;
      const { rowCount } = await exec.query(
        `UPDATE menus
         SET name = $2, content = $3, updated_at = ${NOW_UTC}
         WHERE id = $1`,
        [id, name, content]
      );
      return rowCount > 0 ? selectOne(exec, 'm.id = $1', [id]) : null;
    },

    async listByMeal(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT ${MENU_COLUMNS} FROM menus m JOIN meals me ON me.id = m.meal_id
         WHERE m.meal_id = $1
         ORDER BY m.name, m.id`,
        [a[0]]
      );
      return rows;
    },

    async listAll(...args) {
      const { db: exec } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT ${MENU_COLUMNS} FROM menus m JOIN meals me ON me.id = m.meal_id
         ORDER BY me.id, m.name, m.id`
      );
      return rows;
    },

    /** Slot copies keep their content; their source_menu_id becomes NULL. */
    async deleteMenu(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rowCount } = await exec.query('DELETE FROM menus WHERE id = $1', [a[0]]);
      return rowCount > 0;
    },
  };
}
