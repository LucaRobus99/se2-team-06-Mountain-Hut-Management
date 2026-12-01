import { createExecutorOf } from './executor.js';

const HIKE_COLUMNS = `h.id, h.hiker_id AS "hikerId", h.destination, h.route,
  h.passage_points AS "passagePoints", h.departure_at AS "departureAt",
  h.expected_return_at AS "expectedReturnAt", h.completed_at AS "completedAt",
  h.created_at AS "createdAt"`;

/**
 * MH-20 registered hikes. Times are hut-local 'YYYY-MM-DDTHH:MM' text, so
 * comparing them as strings orders them in time. A hike is the half-open
 * interval [departureAt, expectedReturnAt).
 */
export function createHikeDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    /** Inserts a hike and returns it. `passagePoints` defaults to []. */
    async createHike(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { hikerId, destination, route, passagePoints = [], departureAt, expectedReturnAt } = a[0];
      const { rows } = await exec.query(
        `INSERT INTO hikes AS h (hiker_id, destination, route, passage_points, departure_at, expected_return_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${HIKE_COLUMNS}`,
        [hikerId, destination, route, passagePoints, departureAt, expectedReturnAt]
      );
      return rows[0];
    },

    async findById(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(`SELECT ${HIKE_COLUMNS} FROM hikes h WHERE h.id = $1`, [a[0]]);
      return rows[0] ?? null;
    },

    /**
     * First active hike of `hikerId` overlapping [departureAt, expectedReturnAt),
     * or null. Touching intervals (one returns when the next departs) do not
     * overlap. Completed or cancelled hikes (MH-22) are ignored.
     */
    async findOverlappingActive(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [hikerId, departureAt, expectedReturnAt] = a;
      const { rows } = await exec.query(
        `SELECT ${HIKE_COLUMNS} FROM hikes h
         WHERE h.hiker_id = $1 AND h.completed_at IS NULL
           AND h.departure_at < $3 AND $2 < h.expected_return_at
         ORDER BY h.departure_at, h.id
         LIMIT 1`,
        [hikerId, departureAt, expectedReturnAt]
      );
      return rows[0] ?? null;
    },

    /** The hiker's own hikes, newest departure first. */
    async listByHiker(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        `SELECT ${HIKE_COLUMNS} FROM hikes h
         WHERE h.hiker_id = $1
         ORDER BY h.departure_at DESC, h.id DESC`,
        [a[0]]
      );
      return rows;
    },
  };
}
