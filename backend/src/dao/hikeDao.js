import { createExecutorOf } from './executor.js';

/** Column list without aliases — PGlite may lowercase quoted identifiers. */
const HIKE_COLUMNS = [
  'h.id',
  'h.hiker_id',
  'h.destination',
  'h.departure_location',
  'h.route',
  'h.passage_points',
  'h.departure_at',
  'h.expected_return_at',
  'h.completed_at',
  'h.created_at',
].join(', ');

/** Maps DB snake_case columns to camelCase keys the service layer expects. */
function toRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    hikerId: row.hiker_id,
    destination: row.destination,
    departureLocation: row.departure_location ?? null,
    routeDescription: row.route,
    passagePoints: row.passage_points ?? [],
    departureAt: row.departure_at,
    expectedReturnAt: row.expected_return_at,
    completedAt: row.completed_at,
    createdAt: row.created_at,
  };
}

/**
 * MH-20 registered hikes. Times are hut-local 'YYYY-MM-DDTHH:MM' text, so
 * comparing them as strings orders them in time. A hike is the half-open
 * interval [departureAt, expectedReturnAt).
 */
export function createHikeDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    /** Inserts a hike and returns it. `passagePoints` defaults to [], `departureLocation` to null. */
    async createHike(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { hikerId, destination, departureLocation = null, route, passagePoints = [], departureAt, expectedReturnAt } = a[0];
      const { rows } = await exec.query(
        `INSERT INTO hikes AS h (hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING ${HIKE_COLUMNS}`,
        [hikerId, destination, departureLocation, route, passagePoints, departureAt, expectedReturnAt]
      );
      return toRow(rows[0]);
    },

    async findById(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(`SELECT ${HIKE_COLUMNS} FROM hikes h WHERE h.id = $1`, [a[0]]);
      return toRow(rows[0]);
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
      return toRow(rows[0]);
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
      return rows.map(toRow);
    },
  };
}
