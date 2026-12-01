import { createExecutorOf } from './executor.js';

/** MH-20 / issue #57: the fixed catalog of popular hikes (read-only). */
export function createPredefinedHikeDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    async listAll(...args) {
      const { db: exec } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT id, destination, route, passage_points AS "passagePoints"
         FROM predefined_hikes
         ORDER BY destination, id`
      );
      return rows;
    },
  };
}
