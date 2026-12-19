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

    /**
     * MH-22: the one-time open → closed transition, for the hike's owner.
     * Sets completed_at only when the hike exists, belongs to `hikerId` and is
     * still open, in one statement: concurrent calls cannot both succeed (a
     * second UPDATE re-checks `completed_at IS NULL` after the first commits)
     * and a closed hike is never rewritten (completed / cancelled are final).
     * `completedAt` is the hut-local 'YYYY-MM-DDTHH:MM' wall clock from the
     * server (hutTime.localDateTimeInZone), never request input. Only
     * completed_at is written, so ownership and planned times are preserved.
     * Returns the updated hike, or null when nothing changed (missing, foreign
     * or already closed): the caller tells those apart with findById.
     * Throws a TypeError for any other `completedAt`: a UTC ISO string would
     * be stored and make projectHikeStatus return undefined for good.
     */
    async completeOwnedHike(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [hikeId, hikerId, completedAt] = a;
      if (!isLocalDateTime(completedAt)) {
        throw new TypeError('completeOwnedHike expects a hut-local YYYY-MM-DDTHH:MM string.');
      }
      const { rows } = await exec.query(
        // SET targets cannot be qualified with the relation name in Postgres.
        `UPDATE hikes AS h SET completed_at = $3
         WHERE h.id = $1
           AND h.hiker_id = $2
           AND h.completed_at IS NULL
         RETURNING ${HIKE_COLUMNS}`,
        [hikeId, hikerId, completedAt]
      );
      return toRow(rows[0]);
    },

    /**ciao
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
