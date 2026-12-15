import { createExecutorOf } from './executor.js';
import { isLocalDateTime } from '../utils/hutTime.js';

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

/** Hiker columns for staff views. Never password_hash, avatar or profile notes. */
const STAFF_HIKER_COLUMNS = [
  'u.name AS hiker_name',
  'u.email AS hiker_email',
  'u.phone AS hiker_phone',
  'u.emergency_contact AS hiker_emergency_contact',
].join(', ');

/** Staff row: the hike plus the linked hiker's identity and contact. */
function toStaffRow(row) {
  return {
    ...toRow(row),
    hikerName: row.hiker_name,
    hikerEmail: row.hiker_email,
    hikerPhone: row.hiker_phone ?? null,
    emergencyContact: row.hiker_emergency_contact ?? null,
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
        `INSERT INTO hikes (hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at, completed_at, created_at`,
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

    async updateHikeCompletion(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [hikeId, completedAt] = a;
      const { rows } = await exec.query(
        // Only the first closure is recorded; repeated calls leave the timestamp untouched.
        `UPDATE hikes
         SET completed_at = $1
         WHERE id = $2 AND completed_at IS NULL
         RETURNING id, hiker_id, destination, departure_location, route, passage_points, departure_at, expected_return_at, completed_at, created_at`,
        [completedAt, hikeId]
      );
      return toRow(rows[0]);
    },

    /**
     * MH-21: hikes in progress for staff monitoring, across all hikers.
     * Active = planned departure reached (departure_at <= nowLocal, issue #53)
     * and not completed or cancelled (completed_at IS NULL, MH-22).
     * No upper bound on expected_return_at: overdue hikes stay listed.
     * `nowLocal` is the hut-local 'YYYY-MM-DDTHH:MM' wall clock, computed by
     * the caller (see hutTime.localDateTimeInZone), so tests can freeze it.
     * Ordered by expected return (most urgent first), then id.
     * Throws a TypeError for any other `nowLocal`: the comparison is on text,
     * so undefined (→ empty list) or a Date (→ UTC, not hut time) would
     * otherwise return a wrong list without any error.
     * Invariant with services/hikeStatus.js: a hike is returned here exactly
     * when projectHikeStatus(hike, nowLocal) is in ON_TRAIL_STATUSES. Change
     * both together.
     */
    async listActiveForStaff(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [nowLocal] = a;
      if (!isLocalDateTime(nowLocal)) {
        throw new TypeError('listActiveForStaff expects a hut-local YYYY-MM-DDTHH:MM string.');
      }
      const { rows } = await exec.query(
        `SELECT ${HIKE_COLUMNS}, ${STAFF_HIKER_COLUMNS}
         FROM hikes h
         JOIN users u ON u.id = h.hiker_id
         WHERE h.completed_at IS NULL
           AND h.departure_at <= $1
         ORDER BY h.expected_return_at ASC, h.id ASC`,
        [nowLocal]
      );
      return rows.map(toStaffRow);
    },
  };
}
