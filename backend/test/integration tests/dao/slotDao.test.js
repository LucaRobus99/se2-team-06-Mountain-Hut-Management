import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createTestDb } from '../helpers/dbHelper.js';
import { createSlotDao } from '../../../src/dao/slotDao.js';

async function insertBookingForSlot(db, slotId, status, partySize = 2) {
  const { rows: userRows } = await db.query('SELECT id FROM users ORDER BY id LIMIT 1');
  const hikerId = userRows[0]?.id ?? 1;

  const { rows } = await db.query(
    `INSERT INTO bookings (slot_id, hiker_id, contact_name, party_size, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [slotId, hikerId, 'Test Guest', partySize, status]
  );
  return rows[0].id;
}

describe('SlotDao - Integration Tests', () => {
  let db;
  let slotDao;

  beforeEach(() => {
    db = createTestDb();
    slotDao = createSlotDao(db);
  });

  afterEach(async () => {
    await db.close();
  });

  describe('findById', () => {
    it('should return the correct slot and resolved meal type when ID exists', async () => {
      const slot = await slotDao.findById(3);

      expect(slot).toBeDefined();
      expect(slot).not.toBeNull();
      expect(slot.id).toBe(3);
      expect(slot.date).toBe('2026-11-15');
      expect(slot.start_time).toBe('12:00');
      expect(slot.status).toBe('available');
      expect(slot.meal).toBe('lunch');
    });

    it('should return null if slot ID does not exist', async () => {
      const slot = await slotDao.findById(9999);
      expect(slot).toBeNull();
    });
  });

  describe('listByDate', () => {
    it('should return all slots for a given date ordered by start time', async () => {
      const slots = await slotDao.listByDate('2026-11-15');

      expect(slots).toBeInstanceOf(Array);
      expect(slots.length).toBeGreaterThan(0);

      expect(slots[0].date).toBe('2026-11-15');
      expect(slots[0].start_time).toBe('09:00');
      expect(slots[0].meal).toBe('breakfast');
    });

    it('should return an empty array if no slots exist for the given date', async () => {
      const slots = await slotDao.listByDate('2099-01-01');
      expect(slots).toEqual([]);
    });

    it('should exclude archived slots', async () => {
      await db.query("UPDATE slots SET archived_at = '2026-11-01T00:00:00.000Z' WHERE id = 3");
      const slots = await slotDao.listByDate('2026-11-15');
      expect(slots.some((s) => s.id === 3)).toBe(false);
    });
  });

  describe('findMealByType', () => {
    it('should return the correct meal record when a valid meal type exists', async () => {
      const meal = await slotDao.findMealByType('lunch');
      expect(meal).toBeDefined();
      expect(meal).not.toBeNull();
      expect(meal.meal_type).toBe('lunch');
      expect(meal).toHaveProperty('id');
    });

    it('should return null if no meal matches the given type', async () => {
      const meal = await slotDao.findMealByType('brunch');
      expect(meal).toBeNull();
    });
  });

  describe('getTablesWithFreeForSlot & getTablesWithFreeForSlots', () => {
    it('should return tables associated with the slot and calculate free seats correctly', async () => {
      const tables = await slotDao.getTablesWithFreeForSlot(3);

      expect(tables).toBeInstanceOf(Array);
      expect(tables.length).toBeGreaterThan(0);

      const firstTable = tables[0];
      expect(firstTable).toHaveProperty('slot_id');
      expect(firstTable).toHaveProperty('id');
      expect(firstTable).toHaveProperty('label');
      expect(firstTable).toHaveProperty('seats');
      expect(firstTable).toHaveProperty('free');
      expect(firstTable.free).toBeLessThanOrEqual(firstTable.seats);
    });

    it('should return tables for multiple slots at once', async () => {
      const tables = await slotDao.getTablesWithFreeForSlots([3, 4]);
      expect(tables).toBeInstanceOf(Array);
      expect(tables.length).toBeGreaterThan(0);
    });

    it('should support excluding a specific booking ID via exceptBookingId', async () => {
      const withoutExclusion = await slotDao.getTablesWithFreeForSlots([3]);
      const withExclusion = await slotDao.getTablesWithFreeForSlots([3], 999999);

      expect(withExclusion).toEqual(withoutExclusion);
    });

    it('should reduce free seats for confirmed bookings and restore them when excluded via exceptBookingId', async () => {
      const meal = await slotDao.findMealByType('lunch');
      const slotId = await slotDao.createSlot({
        date: '2026-12-15',
        startTime: '12:00',
        endTime: '13:00',
        mealId: meal.id,
      });
      const tableId = await slotDao.createTable({ label: 'FreeSeatTable', seats: 6 });
      await slotDao.addTableToSlot(slotId, tableId, 6);

      const bookingId = await insertBookingForSlot(db, slotId, 'confirmed', 4);
      await db.query(
        `INSERT INTO booking_seats (booking_id, table_id, seats) VALUES ($1, $2, 4)`,
        [bookingId, tableId]
      );

      const [withBooking] = await slotDao.getTablesWithFreeForSlots([slotId]);
      expect(withBooking.free).toBe(2);

      const [withoutBooking] = await slotDao.getTablesWithFreeForSlots([slotId], bookingId);
      expect(withoutBooking.free).toBe(6);
    });

    it('should return an empty array for a slot that has no tables assigned (zero capacity)', async () => {
      const tables = await slotDao.getTablesWithFreeForSlot(8);
      expect(tables).toEqual([]);
    });

    it('should return an empty array if empty slotIds array is passed to getTablesWithFreeForSlots', async () => {
      const tables = await slotDao.getTablesWithFreeForSlots([]);
      expect(tables).toEqual([]);
    });
  });

  describe('getTableSetForSlot & getTableSetForSlots', () => {
    it('should return the table set for a specific slot', async () => {
      const tableSet = await slotDao.getTableSetForSlot(3);
      expect(tableSet).toBeInstanceOf(Array);
      if (tableSet.length > 0) {
        expect(tableSet[0]).toHaveProperty('tableId');
        expect(tableSet[0]).toHaveProperty('seats');
      }
    });

    it('should return a Map of table sets keyed by slot ID for multiple slots', async () => {
      const map = await slotDao.getTableSetForSlots([3, 8]);
      expect(map).toBeInstanceOf(Map);
      expect(map.has(3)).toBe(true);
      expect(map.has(8)).toBe(true);
      expect(Array.isArray(map.get(3))).toBe(true);
      expect(map.get(8)).toEqual([]);
    });
  });

  describe('Slot and Table Creation / Management', () => {
    it('should create a new slot and return its ID', async () => {
      const meal = await slotDao.findMealByType('lunch');

      const newSlotId = await slotDao.createSlot({
        date: '2026-12-01',
        startTime: '13:00',
        endTime: '15:00',
        mealId: meal.id,
        status: 'available',
      });
      expect(newSlotId).toBeDefined();
      expect(typeof newSlotId).toBe('number');
    });

    it('should default status to available when omitted in createSlot', async () => {
      const meal = await slotDao.findMealByType('breakfast');
      const slotId = await slotDao.createSlot({
        date: '2026-12-03',
        startTime: '08:00',
        endTime: '09:00',
        mealId: meal.id,
      });

      const created = await slotDao.findById(slotId);
      expect(created.status).toBe('available');
    });

    it('should find a table by label, create a new table, list it, and delete it', async () => {
      const label = 'TestTable-99';
      let table = await slotDao.findTableByLabel(label);
      expect(table).toBeNull();

      const newTableId = await slotDao.createTable({ label, seats: 4 });
      expect(newTableId).toBeDefined();

      table = await slotDao.findTableByLabel(label);
      expect(table).not.toBeNull();
      expect(table.id).toBe(newTableId);

      const allTables = await slotDao.listTables();
      expect(allTables.some((t) => t.id === newTableId && t.label === label)).toBe(true);

      const deleted = await slotDao.deleteTable(newTableId);
      expect(deleted).toBe(true);

      const deletedAgain = await slotDao.deleteTable(newTableId);
      expect(deletedAgain).toBe(false);
    });

    it('should mark assigned tables as non-removable in listTables', async () => {
      const meal = await slotDao.findMealByType('lunch');
      const slotId = await slotDao.createSlot({
        date: '2026-12-04',
        startTime: '12:00',
        endTime: '13:00',
        mealId: meal.id,
      });
      const tableId = await slotDao.createTable({ label: 'AssignedTable', seats: 4 });
      await slotDao.addTableToSlot(slotId, tableId, 4);

      const tables = await slotDao.listTables();
      const target = tables.find((t) => t.id === tableId);
      expect(target.removable).toBe(false);
    });

    it('should add a table to a slot', async () => {
      const meal = await slotDao.findMealByType('lunch');

      const slotId = await slotDao.createSlot({
        date: '2026-12-02',
        startTime: '10:00',
        endTime: '11:00',
        mealId: meal.id,
      });
      const tableId = await slotDao.createTable({ label: 'SlotTestTable', seats: 4 });

      await expect(slotDao.addTableToSlot(slotId, tableId, 4)).resolves.not.toThrow();

      const tables = await slotDao.getTablesWithFreeForSlot(slotId);
      expect(tables.length).toBe(1);
      expect(tables[0].seats).toBe(4);
    });
  });

  describe('listByDateRange, listTimePatterns, hasAnyConfirmedBookingInRange & clearSlotsByDateRange', () => {
    it('should list active slots within a date range and return distinct time patterns', async () => {
      const rangeSlots = await slotDao.listByDateRange('2026-11-15', '2026-11-15');
      expect(Array.isArray(rangeSlots)).toBe(true);
      expect(rangeSlots.length).toBeGreaterThan(0);

      const patterns = await slotDao.listTimePatterns();
      expect(Array.isArray(patterns)).toBe(true);
      expect(patterns.length).toBeGreaterThan(0);
      expect(patterns[0]).toHaveProperty('startTime');
      expect(patterns[0]).toHaveProperty('endTime');
      expect(patterns[0]).toHaveProperty('meal');
    });

    it('should check whether any confirmed booking exists in a date range', async () => {
      const farFutureHasConfirmed = await slotDao.hasAnyConfirmedBookingInRange('2099-01-01', '2099-01-07');
      expect(farFutureHasConfirmed).toBe(false);
    });

    it('should clear active slots without bookings in a date range', async () => {
      const meal = await slotDao.findMealByType('dinner');
      await slotDao.createSlot({
        date: '2026-12-10',
        startTime: '18:00',
        endTime: '19:00',
        mealId: meal.id,
        status: 'available',
      });

      const before = await slotDao.listByDateRange('2026-12-10', '2026-12-10');
      expect(before.length).toBe(1);

      await slotDao.clearSlotsByDateRange('2026-12-10', '2026-12-10');

      const after = await slotDao.listByDateRange('2026-12-10', '2026-12-10');
      expect(after).toEqual([]);
    });

    it('should archive and switch off slots with bookings while deleting slots without bookings in clearSlotsByDateRange', async () => {
      const meal = await slotDao.findMealByType('dinner');

      const bookedSlotId = await slotDao.createSlot({
        date: '2026-12-20',
        startTime: '19:00',
        endTime: '20:00',
        mealId: meal.id,
        status: 'available',
      });
      const freeSlotId = await slotDao.createSlot({
        date: '2026-12-20',
        startTime: '20:30',
        endTime: '21:30',
        mealId: meal.id,
        status: 'available',
      });

      await insertBookingForSlot(db, bookedSlotId, 'cancelled', 2);

      await slotDao.clearSlotsByDateRange('2026-12-20', '2026-12-20');

      expect(await slotDao.listByDateRange('2026-12-20', '2026-12-20')).toEqual([]);
      expect(await slotDao.findById(freeSlotId)).toBeNull();

      const archivedSlot = await slotDao.findById(bookedSlotId);
      expect(archivedSlot).toMatchObject({ id: bookedSlotId, status: 'off' });

      const { rows } = await db.query('SELECT archived_at FROM slots WHERE id = $1', [bookedSlotId]);
      expect(rows[0].archived_at).toBeTruthy();
    });
  });
  describe('listOccupancyByDateRange (MH-12)', () => {
    // A date with no seed slots, so seed changes cannot affect these tests.
    const DAY = '2031-03-10';
    let lunchId;
    let t4;
    let t6;

    beforeEach(async () => {
      lunchId = (await slotDao.findMealByType('lunch')).id;
      t4 = await slotDao.createTable({ label: 'OccT4', seats: 4 });
      t6 = await slotDao.createTable({ label: 'OccT6', seats: 6 });
    });

    async function slotWithTables(date, startTime, endTime, tables = [[t4, 4], [t6, 6]], status) {
      const id = await slotDao.createSlot({ date, startTime, endTime, mealId: lunchId, status });
      for (const [tableId, seats] of tables) await slotDao.addTableToSlot(id, tableId, seats);
      return id;
    }

    /** A staff-created guest booking (no hiker), so several can share one slot. */
    async function book(slotId, status, allocations) {
      const { rows: staff } = await db.query(`SELECT id FROM users WHERE role <> 'hiker' ORDER BY id LIMIT 1`);
      const partySize = allocations.reduce((sum, [, seats]) => sum + seats, 0);
      const { rows } = await db.query(
        `INSERT INTO bookings (slot_id, created_by, contact_name, party_size, status)
         VALUES ($1, $2, 'Occupancy Guest', $3, $4) RETURNING id`,
        [slotId, staff[0].id, partySize, status]
      );
      for (const [tableId, seats] of allocations) {
        await db.query('INSERT INTO booking_seats (booking_id, table_id, seats) VALUES ($1, $2, $3)', [rows[0].id, tableId, seats]);
      }
      return rows[0].id;
    }

    const figures = (row) => ({ capacity: row.capacity, bookedSeats: row.bookedSeats, remainingSeats: row.remainingSeats });

    it('returns a slot without bookings with remaining equal to capacity (AC-O1)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00');

      const [row] = await slotDao.listOccupancyByDateRange(DAY, DAY);

      expect(row).toEqual({
        slotId, date: DAY, startTime: '12:00', endTime: '13:00', status: 'available', meal: 'lunch',
        capacity: 10, bookedSeats: 0, remainingSeats: 10,
      });
    });

    it('returns a slot without tables with all figures at zero (AC-O2)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00', []);

      const rows = await slotDao.listOccupancyByDateRange(DAY, DAY);

      expect(rows).toHaveLength(1);
      expect(rows[0].slotId).toBe(slotId);
      expect(figures(rows[0])).toEqual({ capacity: 0, bookedSeats: 0, remainingSeats: 0 });
    });

    it('counts a booking split over two tables exactly once (AC-O3)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00');
      await book(slotId, 'confirmed', [[t4, 4], [t6, 1]]);

      const [row] = await slotDao.listOccupancyByDateRange(DAY, DAY);

      expect(figures(row)).toEqual({ capacity: 10, bookedSeats: 5, remainingSeats: 5 });
    });

    it('ignores cancelled bookings (AC-O4)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00');
      await book(slotId, 'confirmed', [[t6, 2]]);
      await book(slotId, 'cancelled', [[t6, 3]]);

      const [row] = await slotDao.listOccupancyByDateRange(DAY, DAY);

      expect(figures(row)).toEqual({ capacity: 10, bookedSeats: 2, remainingSeats: 8 });
    });

    it('sums bookings sharing a table and never lets a table go negative (AC-O5)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00');
      await book(slotId, 'confirmed', [[t4, 4], [t6, 1]]);
      await book(slotId, 'confirmed', [[t6, 2]]);
      // Over-booked table (the allocator never does this): T4 holds 4 + 1 on 4 seats.
      await book(slotId, 'confirmed', [[t4, 1]]);

      const [row] = await slotDao.listOccupancyByDateRange(DAY, DAY);

      // T4: max(4 - 5, 0) = 0, T6: 6 - 3 = 3.
      expect(figures(row)).toEqual({ capacity: 10, bookedSeats: 8, remainingSeats: 3 });
    });

    it('is not affected by bookings of another slot using the same tables (AC-O6)', async () => {
      const lunch = await slotWithTables(DAY, '12:00', '13:00');
      const other = await slotWithTables(DAY, '13:00', '14:00');
      await book(other, 'confirmed', [[t4, 4], [t6, 6]]);

      const rows = await slotDao.listOccupancyByDateRange(DAY, DAY);

      expect(rows.map(r => r.slotId)).toEqual([lunch, other]);
      expect(figures(rows[0])).toEqual({ capacity: 10, bookedSeats: 0, remainingSeats: 10 });
      expect(figures(rows[1])).toEqual({ capacity: 10, bookedSeats: 10, remainingSeats: 0 });
    });

    it('excludes archived slots and keeps slots switched off (AC-O7)', async () => {
      const archived = await slotWithTables(DAY, '09:00', '10:00');
      await db.query(`UPDATE slots SET archived_at = '2031-03-01T00:00:00.000Z' WHERE id = $1`, [archived]);
      const off = await slotWithTables(DAY, '12:00', '13:00', [[t4, 4]], 'off');
      await book(off, 'confirmed', [[t4, 2]]);

      const rows = await slotDao.listOccupancyByDateRange(DAY, DAY);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ slotId: off, status: 'off', capacity: 4, bookedSeats: 2, remainingSeats: 2 });
    });

    it('returns only slots inside the inclusive range, ordered by date, start time and id (AC-O8)', async () => {
      await slotWithTables('2031-03-09', '12:00', '13:00');
      const lateFirstDay = await slotWithTables('2031-03-10', '19:00', '20:00');
      const earlyFirstDay = await slotWithTables('2031-03-10', '08:00', '09:00');
      const lastDay = await slotWithTables('2031-03-11', '12:00', '13:00');
      await slotWithTables('2031-03-12', '12:00', '13:00');

      const rows = await slotDao.listOccupancyByDateRange('2031-03-10', '2031-03-11');

      expect(rows.map(r => r.slotId)).toEqual([earlyFirstDay, lateFirstDay, lastDay]);
    });

    it('returns the figures as numbers (AC-O9)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00');
      await book(slotId, 'confirmed', [[t6, 3]]);

      const [row] = await slotDao.listOccupancyByDateRange(DAY, DAY);

      for (const key of ['capacity', 'bookedSeats', 'remainingSeats']) {
        expect(typeof row[key]).toBe('number');
      }
    });

    it('gives the same result inside a transaction and returns [] for an empty range (AC-O10)', async () => {
      const slotId = await slotWithTables(DAY, '12:00', '13:00');
      await book(slotId, 'confirmed', [[t4, 2]]);

      const plain = await slotDao.listOccupancyByDateRange(DAY, DAY);
      const inTx = await db.transaction(tx => slotDao.listOccupancyByDateRange(tx, DAY, DAY));

      expect(inTx).toEqual(plain);
      await expect(slotDao.listOccupancyByDateRange('2031-04-01', '2031-04-07')).resolves.toEqual([]);
    });
  });
});
