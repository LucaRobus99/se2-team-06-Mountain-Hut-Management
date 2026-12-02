import { createExecutorOf } from './executor.js';

/** Maps DB snake_case columns to camelCase key names used by the service. */
function toRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    destination: row.destination,
    route: row.route,
    passagePoints: row.passage_points ?? [],
  };
}

/** MH-20 / issue #57: the fixed catalog of popular hikes (read-only). */
export function createPredefinedHikeDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    async listAll(...args) {
      const { db: exec } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT id, destination, route, passage_points
         FROM predefined_hikes
         ORDER BY destination, id`
      );
      return rows.map(toRow);
    },
  };
}
