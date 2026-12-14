import { createExecutorOf } from './executor.js';

/**
 * DAO for slots and their tables.
 * Methods take an optional executor first (see executor.js).
 */
/** The one free-seats query, shared by the single-slot and multi-slot lookups. */
async function tablesWithFree(exec, slotIds, exceptBookingId = null) {
  if (slotIds.length === 0) return [];
  const placeholders = slotIds.map((_, i) => `$${i + 1}`).join(', ');
  const excludeBooking = exceptBookingId === null ? '' : `AND b.id <> $${slotIds.length + 1}`;
  const { rows } = await exec.query(
    `SELECT st.slot_id,
            dt.id,
            dt.label,
            st.seats,
            st.seats - COALESCE((
              SELECT SUM(bs.seats)
              FROM booking_seats bs
              JOIN bookings b ON b.id = bs.booking_id
              WHERE bs.table_id = dt.id
                AND b.slot_id = st.slot_id
                AND b.status = 'confirmed'
                ${excludeBooking}
            ), 0) AS free
     FROM slot_tables st
     JOIN dining_tables dt ON dt.id = st.table_id
     WHERE st.slot_id IN (${placeholders})
     ORDER BY st.slot_id, dt.id`,
    exceptBookingId === null ? slotIds : [...slotIds, exceptBookingId]
  );
  return rows;
}

/**
 * MH-12: occupancy of every active slot dated in [$1..$2]. Each side is
 * aggregated per key before joining, so a booking split over several tables is
 * never counted twice. Only confirmed bookings count; their seats come from
 * booking_seats (the allocations). Remaining seats use the same per-table rule
 * as tablesWithFree, so occupancy never disagrees with booking availability.
 * Slots without tables or bookings are kept by the LEFT JOINs (zeros).
 */
const OCCUPANCY_SQL = `
WITH range_slots AS (
    SELECT s.id, s.date, s.start_time, s.end_time, s.status, s.meal_id
    FROM slots s
    WHERE s.date BETWEEN $1 AND $2
      AND s.archived_at IS NULL
),
allocated AS (
    SELECT b.slot_id, bs.table_id, SUM(bs.seats) AS booked
    FROM bookings b
    JOIN booking_seats bs ON bs.booking_id = b.id
    JOIN range_slots rs ON rs.id = b.slot_id
    WHERE b.status = 'confirmed'
    GROUP BY b.slot_id, bs.table_id
),
configured AS (
    SELECT st.slot_id,
           SUM(st.seats) AS capacity,
           SUM(GREATEST(st.seats - COALESCE(a.booked, 0), 0)) AS remaining
    FROM slot_tables st
    JOIN range_slots rs ON rs.id = st.slot_id
    LEFT JOIN allocated a ON a.slot_id = st.slot_id AND a.table_id = st.table_id
    GROUP BY st.slot_id
),
booked AS (
    SELECT slot_id, SUM(booked) AS booked
    FROM allocated
    GROUP BY slot_id
)
SELECT rs.id,
       rs.date,
       rs.start_time,
       rs.end_time,
       rs.status,
       m.meal_type AS meal,
       COALESCE(c.capacity, 0)::int AS capacity,
       COALESCE(bk.booked, 0)::int AS booked_seats,
       COALESCE(c.remaining, 0)::int AS remaining_seats
FROM range_slots rs
JOIN meals m ON m.id = rs.meal_id
LEFT JOIN configured c ON c.slot_id = rs.id
LEFT JOIN booked bk ON bk.slot_id = rs.id
ORDER BY rs.date, rs.start_time, rs.id`;

/** Number() keeps the figures numeric on both pg (bigint as string) and PGlite. */
function toOccupancy(row) {
  return {
    slotId: row.id,
    date: row.date,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    meal: row.meal,
    capacity: Number(row.capacity),
    bookedSeats: Number(row.booked_seats),
    remainingSeats: Number(row.remaining_seats),
  };
}

export function createSlotDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    async findById(...args) {
      const { db: exec, args: a } = executorOf(args);
      const slotId = a[0];
      const { rows } = await exec.query(
        `SELECT s.id, s.date, s.start_time, s.end_time, s.status, m.meal_type AS meal
         FROM slots s
         LEFT JOIN meals m ON m.id = s.meal_id
         WHERE s.id = $1`,
        [slotId]
      );
      return rows[0] ?? null;
    },

    async listByDate(...args) {
      const { db: exec, args: a } = executorOf(args);
      const date = a[0];
      const { rows } = await exec.query(
        `SELECT s.id, s.date, s.start_time, s.end_time, s.status, m.meal_type AS meal
         FROM slots s
         LEFT JOIN meals m ON m.id = s.meal_id
         WHERE s.date = $1 AND s.archived_at IS NULL
         ORDER BY s.start_time, s.id`,
        [date]
      );
      return rows;
    },

    /** Look up the employee-selected meal category, independent of time of day. */
    async findMealByType(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        'SELECT id, meal_type FROM meals WHERE meal_type = $1',
        [a[0]]
      );
      return rows[0] ?? null;
    },

    /**
     * Tables assigned to the slot as { slot_id, id, label, seats, free }: the seats
     * the table has in this slot and the seats not taken by confirmed bookings.
     * A slot without rows in `slot_tables` has no tables and therefore zero
     * capacity (issue #17). There is deliberately no fallback to all tables.
     */
    async getTablesWithFreeForSlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      return tablesWithFree(exec, [a[0]]);
    },

    /** Same rows for several slots in one query (slot lists), ordered by slot then table. */
    async getTablesWithFreeForSlots(...args) {
      const { db: exec, args: a } = executorOf(args);
      return tablesWithFree(exec, a[0], a[1]);
    },

    /** The table set of a slot as { tableId, seats }, used to copy it to a new slot. */
    async getTableSetForSlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      const slotId = a[0];
      const { rows } = await exec.query(
        `SELECT table_id AS "tableId", seats FROM slot_tables WHERE slot_id = $1 ORDER BY table_id`,
        [slotId]
      );
      return rows;
    },

    async createSlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      const slot = a[0];
      const { rows } = await exec.query(
        `INSERT INTO slots (date, start_time, end_time, meal_id, status)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id`,
        [slot.date, slot.startTime, slot.endTime, slot.mealId, slot.status ?? 'available']
      );
      return rows[0].id;
    },

    /** Adds a table with its fixed catalog capacity. */
    async addTableToSlot(...args) {
      const { db: exec, args: a } = executorOf(args);
      const slotId = a[0];
      const tableId = a[1];
      const seats = a[2];
      await exec.query(
        `INSERT INTO slot_tables (slot_id, table_id, seats) VALUES ($1, $2, $3)`,
        [slotId, tableId, seats]
      );
    },

    async findTableByLabel(...args) {
      const { db: exec, args: a } = executorOf(args);
      const label = a[0];
      const { rows } = await exec.query(
        `SELECT id, label, seats FROM dining_tables WHERE label = $1`,
        [label]
      );
      return rows[0] ?? null;
    },

    /** Active slots dated in [start..end], with the columns a weekly copy needs. */
    async listByDateRange(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [start, end] = a;
      const { rows } = await exec.query(
        `SELECT id, date, start_time, end_time, status, meal_id
         FROM slots
         WHERE date BETWEEN $1 AND $2 AND archived_at IS NULL
         ORDER BY date, start_time`,
        [start, end]
      );
      return rows;
    },

    /** Foreign keys prevent removing tables referenced by slots or bookings. */
    async deleteTable(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        'DELETE FROM dining_tables WHERE id = $1 RETURNING id', [a[0]]
      );
      return rows.length > 0;
    },

    async createTable(...args) {
      const { db: exec, args: a } = executorOf(args);
      const table = a[0];
      const { rows } = await exec.query(
        `INSERT INTO dining_tables (label, seats) VALUES ($1, $2) RETURNING id`,
        [table.label, table.seats]
      );
      return rows[0].id;
    },

    /**
     * MH-12: occupancy of every active slot dated in [from..to] as
     * { slotId, date, startTime, endTime, status, meal, capacity, bookedSeats,
     * remainingSeats }, ordered by date, start time and id. Slots without
     * bookings or tables are included with zeros; archived slots are not.
     */
    async listOccupancyByDateRange(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [from, to] = a;
      const { rows } = await exec.query(OCCUPANCY_SQL, [from, to]);
      return rows.map(toOccupancy);
    },

    async listTables() {
      const { rows } = await db.query(`SELECT id, label, seats,
        NOT EXISTS (SELECT 1 FROM slot_tables WHERE table_id = dining_tables.id)
        AND NOT EXISTS (SELECT 1 FROM booking_seats WHERE table_id = dining_tables.id) AS removable
        FROM dining_tables ORDER BY label, id`);
      return rows;
    },

    async listTimePatterns() {
      const { rows } = await db.query(`SELECT DISTINCT s.start_time AS "startTime",
        s.end_time AS "endTime", m.meal_type AS meal
        FROM slots s JOIN meals m ON m.id = s.meal_id
        WHERE s.archived_at IS NULL
        ORDER BY "startTime", "endTime", meal`);
      return rows;
    },

    /** Whether any slot dated in [start..end] has at least one confirmed booking. */
    async hasAnyConfirmedBookingInRange(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [start, end] = a;
      const { rowCount } = await exec.query(
        `SELECT 1 FROM bookings b
         JOIN slots s ON s.id = b.slot_id
         WHERE s.date BETWEEN $1 AND $2
           AND b.status = 'confirmed'
         LIMIT 1`,
        [start, end]
      );
      return rowCount > 0;
    },

    /**
     * Clears the active slots in [start..end] for a weekly copy. Slots that still
     * have bookings (only cancelled ones: the caller rejects confirmed bookings)
     * are archived and switched off so those bookings keep their history; the
     * others are deleted, and their slot_tables go with them via CASCADE.
     */
    async clearSlotsByDateRange(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [start, end] = a;
      await exec.query(
        `UPDATE slots s
         SET archived_at = to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), status = 'off'
         WHERE s.date BETWEEN $1 AND $2 AND s.archived_at IS NULL
           AND EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id)`,
        [start, end]
      );
      await exec.query(
        `DELETE FROM slots WHERE date BETWEEN $1 AND $2 AND archived_at IS NULL`,
        [start, end]
      );
    },

    /** The table set of each slot: Map of slotId → [{ tableId, seats }], [] when none. */
    async getTableSetForSlots(...args) {
      const { db: exec, args: a } = executorOf(args);
      const [slotIds] = a;
      const { rows } = await exec.query(
        `SELECT slot_id, table_id, seats
         FROM slot_tables
         WHERE slot_id = ANY($1::int[])
         ORDER BY slot_id, table_id`,
        [slotIds]
      );
      const result = new Map(slotIds.map(slotId => [slotId, []]));
      for (const row of rows) {
        result.get(row.slot_id).push({ tableId: row.table_id, seats: row.seats });
      }
      return result;
    },
  };
}
