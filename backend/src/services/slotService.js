import { createHash } from 'node:crypto';
import { AppError, NotFoundError, ConflictError, ForbiddenError } from '../errors/AppError.js';
import { isStaff, STAFF_ONLY_MESSAGE } from '../auth/roles.js';
import {
  EXPECTED,
  invalid,
  invalidFields,
  isMissing,
  isPositiveInt,
  isValidDate,
  isValidTime,
  parsePositiveInt,
  required,
  tooLong,
  unknown,
} from '../utils/validation.js';
import { canSeat } from './seating.js';
import { assertSlotOpen, seatOrFail } from './bookingRules.js';
import { isInPast, isSlotTooLate, todayInZone } from '../utils/hutTime.js';

const ALLOWED_MEALS = ['breakfast', 'lunch', 'aperitivo', 'dinner'];
const MAX_TABLE_LABEL_LENGTH = 50;

// Query parameters other than the ones read below are ignored on every GET.

export function validateSlotsQuery(query) {
  const details = [];
  const q = query || {};
  const date = q.date;
  if (isMissing(date)) {
    details.push(required('date'));
  } else if (!isValidDate(date)) {
    details.push(invalid('date', EXPECTED.date));
  }
  const meal = q.meal;
  if (isMissing(meal)) {
    details.push(required('meal'));
  } else if (!ALLOWED_MEALS.includes(meal)) {
    details.push(invalid('meal', `one of ${ALLOWED_MEALS.join(', ')}`));
  }
  const partySize = parsePositiveInt(q.partySize);
  if (isMissing(q.partySize)) {
    details.push(required('partySize'));
  } else if (partySize === null) {
    details.push(invalid('partySize', EXPECTED.positiveInt));
  }
  if (details.length > 0) {
    throw invalidFields(details);
  }
  return { date, meal, partySize };
}

function validateSeatingQuery(query) {
  const details = [];
  const q = query || {};
  let partySize = null;
  if (isMissing(q.partySize)) {
    details.push(required('partySize'));
  } else {
    partySize = parsePositiveInt(q.partySize);
    if (partySize === null) {
      details.push(invalid('partySize', EXPECTED.positiveInt));
    }
  }
  if (details.length > 0) {
    throw invalidFields(details);
  }
  return { partySize };
}

function publicTables(tables) {
  return tables.map((t) => ({
    tableId: t.id,
    tableLabel: t.label,
    seats: Number(t.seats),
    freeSeats: Number(t.free),
  }));
}

function freeSeats(tables) {
  return tables.reduce((sum, t) => sum + Math.max(0, Number(t.free)), 0);
}

function toMinutes(time) {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Checks [startTime, endTime) against the other slots of the same day.
 * Returns null when it fits, otherwise a validation detail naming the first
 * overlapping slot and a suggested time just before the overlap:
 * - the slot starts before the other one → end it when the other one starts;
 * - the slot starts inside the other one → start it when that one (and any slot
 *   right after it) ends. Slots can start at any time, independent of meal type.
 * Back-to-back slots (12:00-13:00, 13:00-14:00) do not overlap. 'HH:MM' strings
 * compare correctly as text.
 */
function findOverlap(daySlots, startTime, endTime) {
  const sorted = [...daySlots].sort((a, b) => a.start_time.localeCompare(b.start_time));
  const first = sorted.find((s) => s.start_time < endTime && startTime < s.end_time);
  if (!first) return null;

  const base = `The slot overlaps slot ${first.id} (${first.start_time}-${first.end_time}).`;
  if (startTime < first.start_time) {
    return {
      field: 'endTime',
      rule: 'overlap',
      message: `${base} End it at ${first.start_time} or earlier.`,
      overlapsSlotId: first.id,
      suggestedEndTime: first.start_time,
    };
  }

  let freeStart = first.end_time;
  for (const s of sorted) {
    if (s.start_time <= freeStart && freeStart < s.end_time) freeStart = s.end_time;
  }
  return {
    field: 'startTime',
    rule: 'overlap',
    message: `${base} Start it at ${freeStart} or later.`,
    overlapsSlotId: first.id,
    suggestedStartTime: freeStart,
  };
}

function toSlotResponse(slot, tables) {
  return {
    id: slot.id,
    date: slot.date,
    startTime: slot.start_time,
    endTime: slot.end_time,
    durationMinutes: toMinutes(slot.end_time) - toMinutes(slot.start_time),
    status: slot.status,
    meal: slot.meal,
    tables: tables.map((t) => ({
      tableId: t.id,
      tableIdentifier: t.label,
      tableLabel: t.label,
      seats: Number(t.seats),
      freeSeats: Number(t.free),
    })),
  };
}

function validateCreateSlotBody(body) {
  const details = [];
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    details.push(invalid('body', EXPECTED.object));
    return { details, value: null };
  }

  const allowed = ['date', 'startTime', 'endTime', 'meal', 'tables', 'copyTablesFromSlotId'];
  for (const key of Object.keys(body)) {
    if (!allowed.includes(key)) {
      details.push(unknown(key));
    }
  }

  const date = body.date;
  if (isMissing(date)) {
    details.push(required('date'));
  } else if (!isValidDate(date)) {
    details.push(invalid('date', EXPECTED.date));
  }

  const startTime = body.startTime;
  if (isMissing(startTime)) {
    details.push(required('startTime'));
  } else if (!isValidTime(startTime)) {
    details.push(invalid('startTime', EXPECTED.time));
  }

  // A slot always has an end time on the same day, after its start.
  const endTime = body.endTime;
  if (isMissing(endTime)) {
    details.push(required('endTime'));
  } else if (!isValidTime(endTime)) {
    details.push(invalid('endTime', EXPECTED.time));
  } else if (isValidTime(startTime) && endTime <= startTime) {
    details.push(invalid('endTime', 'after startTime on the same day'));
  }

  // A meal is a category chosen by staff, not an automatically inferred time band.
  const meal = body.meal;
  if (isMissing(meal)) {
    details.push(required('meal'));
  } else if (!ALLOWED_MEALS.includes(meal)) {
    details.push(invalid('meal', `one of ${ALLOWED_MEALS.join(', ')}`));
  }

  let tables = body.tables;
  if (!isMissing(tables)) {
    if (!Array.isArray(tables)) {
      details.push(invalid('tables', EXPECTED.array));
      tables = null;
    } else {
      const validated = [];
      tables.forEach((t, idx) => {
        if (!t || typeof t !== 'object' || Array.isArray(t)) {
          details.push(invalid(`tables[${idx}]`, EXPECTED.object));
          return;
        }
        const tAllowed = ['tableIdentifier', 'tableLabel', 'seats'];
        for (const key of Object.keys(t)) {
          if (!tAllowed.includes(key)) {
            details.push(unknown(`tables[${idx}].${key}`));
          }
        }
        // tableLabel is accepted as another name for tableIdentifier; send one of them.
        // Errors name the field the client actually sent (tableIdentifier when neither is).
        const name = isMissing(t.tableIdentifier) && !isMissing(t.tableLabel) ? 'tableLabel' : 'tableIdentifier';
        const field = `tables[${idx}].${name}`;
        const identifier = t[name];
        let label = null;
        if (!isMissing(t.tableIdentifier) && !isMissing(t.tableLabel)) {
          details.push({ field, rule: 'conflict', message: 'Send either tableIdentifier or tableLabel, not both.' });
        } else if (isMissing(identifier) || (typeof identifier === 'string' && identifier.trim() === '')) {
          details.push(required(field));
        } else if (typeof identifier !== 'string') {
          details.push(invalid(field, EXPECTED.string));
        } else {
          label = identifier.trim();
        }
        const seats = isPositiveInt(t.seats) ? t.seats : null;
        if (seats === null) {
          details.push(invalid(`tables[${idx}].seats`, EXPECTED.positiveInt));
        }
        if (label !== null && seats !== null) {
          if (label.length > MAX_TABLE_LABEL_LENGTH) {
            details.push(tooLong(field, MAX_TABLE_LABEL_LENGTH));
          }
          if (validated.some((v) => v.tableIdentifier === label)) {
            details.push({ field, rule: 'duplicate', message: `${label} is listed more than once.` });
          }
          validated.push({ tableIdentifier: label, seats });
        }
      });
      tables = validated;
    }
  }

  let copyTablesFromSlotId = null;
  if (!isMissing(body.copyTablesFromSlotId)) {
    if (isPositiveInt(body.copyTablesFromSlotId)) {
      copyTablesFromSlotId = body.copyTablesFromSlotId;
    } else {
      details.push(invalid('copyTablesFromSlotId', EXPECTED.positiveInt));
    }
  }

  // A slot gets its table set either from the request or as a copy, never both.
  if (copyTablesFromSlotId !== null && Array.isArray(tables) && tables.length > 0) {
    details.push({ field: 'tables', rule: 'conflict', message: 'Send either tables or copyTablesFromSlotId, not both.' });
  }

  if (details.length > 0) {
    return { details, value: null };
  }

  return {
    details: [],
    value: {
      date,
      startTime,
      endTime,
      meal,
      tables: tables ?? [],
      copyTablesFromSlotId,
    },
  };
}

/** Staff slot list filters: `date` (the caller defaults it to today) and `meal`, both optional. */
function validateListSlotsQuery(query) {
  const details = [];
  const q = query || {};
  const date = isMissing(q.date) ? null : q.date;
  if (date !== null && !isValidDate(date)) {
    details.push(invalid('date', EXPECTED.date));
  }
  const meal = isMissing(q.meal) ? null : q.meal;
  if (meal !== null && !ALLOWED_MEALS.includes(meal)) {
    details.push(invalid('meal', `one of ${ALLOWED_MEALS.join(', ')}`));
  }
  if (details.length > 0) {
    throw invalidFields(details);
  }
  return { date, meal };
}

/** MH-09: checks the copy-week body; `today` is the hut's date. No database access. */
function validateWeeklyCopyInput(body, today) {
  const { sourceWeekStart, targetWeekStart } = body ?? {};
  const details = [];
  // A valid 'YYYY-MM-DD' as a UTC midnight Date, else null.
  const utcDate = value => (isValidDate(value) ? new Date(`${value}T00:00:00Z`) : null);
  const sourceDate = utcDate(sourceWeekStart);
  const targetDate = utcDate(targetWeekStart);

  // Missing, badly formatted and not-a-Monday are distinct errors for the client.
  if (isMissing(sourceWeekStart)) {
    details.push(required('sourceWeekStart'));
  } else if (!sourceDate) {
    details.push(invalid('sourceWeekStart', EXPECTED.date));
  } else if (sourceDate.getUTCDay() !== 1) {
    details.push({ field: 'sourceWeekStart', rule: 'invalid', message: 'sourceWeekStart must be a Monday.' });
  }

  if (isMissing(targetWeekStart)) {
    details.push(required('targetWeekStart'));
  } else if (!targetDate) {
    details.push(invalid('targetWeekStart', EXPECTED.date));
  } else if (targetDate.getUTCDay() !== 1) {
    details.push({ field: 'targetWeekStart', rule: 'invalid', message: 'targetWeekStart must be a Monday.' });
  } else if (targetWeekStart <= today) {
    // Like slot creation: no slots in the past. A week that has already
    // started would also lose its past slots, which belong to history.
    details.push({ field: 'targetWeekStart', rule: 'past', message: 'The destination week must not have started yet.' });
  }

  // Compare the two weeks only when both are valid.
  if (details.length === 0 && targetDate.getTime() <= sourceDate.getTime()) {
    details.push({
      field: 'targetWeekStart',
      rule: targetDate.getTime() === sourceDate.getTime() ? 'conflict' : 'order',
      message: 'targetWeekStart must be strictly after sourceWeekStart.',
    });
  }

  if (details.length > 0) throw invalidFields(details);
  return { sourceDate, targetDate };
}

/**
 * MH-09: fingerprint of both weeks (every slot's time, meal, status and tables).
 * A preview returns it; a copy sent with `expectedRevision` is refused when any
 * slot was added, removed or edited in between, not only when ids differ.
 */
function weekRevision(sourceSlots, targetSlots, tableSets) {
  const describe = slots => slots.map(s => [s.id, s.date, s.start_time, s.end_time, s.meal_id, s.status, tableSets.get(s.id) ?? []]);
  return createHash('sha256').update(JSON.stringify([describe(sourceSlots), describe(targetSlots)])).digest('hex').slice(0, 16);
}

/** MH-09: rejects a copy whose preview no longer matches the weeks (optimistic check). */
function assertPreviewCurrent(body, week) {
  const changed = label => new ConflictError(`The ${label} schedule changed. Review the weekly copy again.`, 'WEEKLY_COPY_CHANGED');
  for (const [key, slots, label] of [
    ['expectedSourceSlotIds', week.sourceSlots, 'source'],
    ['expectedTargetSlotIds', week.targetSlots, 'destination'],
  ]) {
    const expected = body[key];
    const actual = slots.map(slot => slot.id);
    if (expected !== undefined && (!Array.isArray(expected) || expected.length !== actual.length || actual.some(id => !expected.includes(id)))) {
      throw changed(label);
    }
  }
  if (body.expectedRevision !== undefined && body.expectedRevision !== week.revision) throw changed('weekly');
}

/** The seven 'YYYY-MM-DD' dates of the week starting on `monday` (a UTC Date). */
function weekDates(monday) {
  return Array.from({ length: 7 }, (_, i) =>
    new Date(monday.getTime() + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
}

export function createSlotService({ slotDao, db, timeZone, now = () => new Date() }) {
  async function loadSlot(slotIdRaw) {
    const slotId = parsePositiveInt(slotIdRaw);
    if (slotId === null) throw new NotFoundError('Slot not found.', 'SLOT_NOT_FOUND');
    const slot = await slotDao.findById(slotId);
    if (!slot) {
      throw new NotFoundError('Slot not found.', 'SLOT_NOT_FOUND');
    }
    return slot;
  }

  /** Tables (with free seats) of several slots in one query, as Map(slotId → rows). */
  async function tablesGroupedBySlot(slots) {
    const rows = await slotDao.getTablesWithFreeForSlots(slots.map((s) => s.id));
    const bySlot = new Map(slots.map((s) => [s.id, []]));
    for (const row of rows) bySlot.get(row.slot_id).push(row);
    return bySlot;
  }

  /** Slot management is staff only (MH-02). */
  function assertStaff(user) {
    if (!isStaff(user)) {
      throw new ForbiddenError(STAFF_ONLY_MESSAGE, 'FORBIDDEN');
    }
  }

  /** MH-09: the source and destination week dates of a valid copy-week body. */
  function parseWeeklyCopy(body) {
    const { sourceDate, targetDate } = validateWeeklyCopyInput(body, todayInZone(timeZone, now()));
    return { source: weekDates(sourceDate), target: weekDates(targetDate) };
  }

  /**
   * MH-09: loads both weeks through `exec` (the transaction when copying) and
   * applies the rules that need the database: the source has slots, and no
   * destination slot has a confirmed booking.
   */
  async function loadWeeklyCopy(exec, source, target) {
    const sourceSlots = await slotDao.listByDateRange(exec, source[0], source[6]);
    if (sourceSlots.length === 0) {
      // Copying nothing would only wipe the destination week.
      throw invalidFields([{ field: 'sourceWeekStart', rule: 'empty', message: 'The source week has no slots to copy.' }]);
    }
    if (await slotDao.hasAnyConfirmedBookingInRange(exec, target[0], target[6])) {
      throw new ConflictError(
        'The destination week contains confirmed bookings and cannot be overwritten.',
        'WEEKLY_COPY_CONFLICT',
        [{ field: 'targetWeekStart', rule: 'conflict', message: `Destination week starting ${target[0]} has existing confirmed bookings.` }]
      );
    }
    const targetSlots = await slotDao.listByDateRange(exec, target[0], target[6]);
    const tableSets = await slotDao.getTableSetForSlots(exec, [...sourceSlots, ...targetSlots].map(slot => slot.id));
    return { sourceSlots, targetSlots, tableSets, revision: weekRevision(sourceSlots, targetSlots, tableSets) };
  }

  return {
    async createSlot(user, body) {
      assertStaff(user);
      const { details, value } = validateCreateSlotBody(body);
      if (details.length > 0) {
        throw invalidFields(details);
      }

      // Slots cannot be created in the past (hut local time).
      if (isInPast(value.date, value.startTime, { timeZone, now: now() })) {
        const field = value.date < todayInZone(timeZone, now()) ? 'date' : 'startTime';
        throw invalidFields([
          { field, rule: 'past', message: 'Slots cannot be created in the past.' },
        ]);
      }

      let slotId;
      const doCreate = async (exec) => {
        // No fixed breakfast/lunch/dinner timetable: the employee chooses the meal.
        const meal = await slotDao.findMealByType(exec, value.meal);
        if (!meal) {
          throw invalidFields([invalid('meal', `one of ${ALLOWED_MEALS.join(', ')}`)]);
        }

        // Checked inside the transaction so two concurrent creations cannot both fit.
        const daySlots = await slotDao.listByDate(exec, value.date);
        const overlap = findOverlap(daySlots, value.startTime, value.endTime);
        if (overlap) {
          throw new ConflictError('The slot overlaps another slot.', 'SLOT_OVERLAP', [overlap]);
        }

        // Reusing a table set copies its tables and seats into the new slot;
        // later changes to either slot do not affect the other (issue #17).
        let tableSet = null;
        if (value.copyTablesFromSlotId) {
          const sourceSlot = await slotDao.findById(exec, value.copyTablesFromSlotId);
          if (!sourceSlot) {
            throw new NotFoundError('Slot not found.', 'SLOT_NOT_FOUND');
          }
          tableSet = await slotDao.getTableSetForSlot(exec, sourceSlot.id);
        }

        const id = await slotDao.createSlot(exec, {
          date: value.date,
          startTime: value.startTime,
          endTime: value.endTime,
          mealId: meal.id,
          status: 'available',
        });

        if (tableSet) {
          for (const t of tableSet) {
            await slotDao.addTableToSlot(exec, id, t.tableId, t.seats);
          }
        } else {
          // Explicitly defining a new physical table is supported for existing API clients.
          // An existing label must always retain its catalog capacity (#47).
          for (const t of value.tables) {
            const table = await slotDao.findTableByLabel(exec, t.tableIdentifier);
            if (table && Number(table.seats) !== t.seats) {
              throw new ConflictError(`${t.tableIdentifier} has a fixed capacity of ${table.seats} seats. Choose that capacity or define a different table.`, 'TABLE_CAPACITY_MISMATCH');
            }
            const tableId = table ? table.id : await slotDao.createTable(exec, { label: t.tableIdentifier, seats: t.seats });
            await slotDao.addTableToSlot(exec, id, tableId, t.seats);
          }
        }

        return id;
      };

      try {
        if (db && typeof db.transaction === 'function') {
          slotId = await db.transaction(async (tx) => doCreate(tx));
        } else {
          slotId = await doCreate();
        }
      } catch (err) {
        if (err instanceof AppError) throw err;
        // Safety nets: the DB triggers caught something the checks above missed.
        if (err?.message?.includes('overlaps another slot')) {
          throw new ConflictError('The slot overlaps another slot.', 'SLOT_OVERLAP', [
            { field: 'startTime', rule: 'overlap', message: 'The slot overlaps another slot on this date.' },
          ]);
        }
        throw err;
      }

      return this.getSlot(user, slotId);
    },

    async listCatalog(user) {
      assertStaff(user);
      const [tables, timePatterns] = await Promise.all([slotDao.listTables(), slotDao.listTimePatterns()]);
      return { tables: tables.map(t => ({ tableId: t.id, tableIdentifier: t.label, seats: Number(t.seats), removable: t.removable !== false })), timePatterns };
    },

    async createCatalogTable(user, body) {
      assertStaff(user);
      const label = typeof body?.tableIdentifier === 'string' ? body.tableIdentifier.trim() : '';
      const seats = body?.seats;
      const details = [];
      if (!label) details.push(required('tableIdentifier'));
      else if (label.length > MAX_TABLE_LABEL_LENGTH) details.push(tooLong('tableIdentifier', MAX_TABLE_LABEL_LENGTH));
      if (!isPositiveInt(seats)) details.push(invalid('seats', EXPECTED.positiveInt));
      if (details.length) throw invalidFields(details);
      return db.transaction(async exec => {
        if (await slotDao.findTableByLabel(exec, label)) {
          throw new ConflictError('A table with this identifier already exists.', 'TABLE_ALREADY_EXISTS');
        }
        const tableId = await slotDao.createTable(exec, { label, seats });
        return { tableId, tableIdentifier: label, seats };
      });
    },

    async deleteCatalogTable(user, tableIdRaw) {
      assertStaff(user);
      const tableId = parsePositiveInt(tableIdRaw);
      if (!Number.isSafeInteger(tableId) || tableId > 2147483647) {
        throw invalidFields([invalid('tableId', EXPECTED.positiveInt)]);
      }
      try {
        await db.transaction(async exec => {
          if (!await slotDao.deleteTable(exec, tableId)) {
            throw new NotFoundError('Table not found.', 'TABLE_NOT_FOUND');
          }
        });
      } catch (error) {
        if (error?.code === '23503') {
          throw new ConflictError('This table is used by an existing slot or reservation and cannot be removed.', 'TABLE_IN_USE');
        }
        throw error;
      }
    },

    async getSlot(user, slotIdRaw) {
      assertStaff(user);
      const slot = await loadSlot(slotIdRaw);

      const tables = await slotDao.getTablesWithFreeForSlot(slot.id);
      return toSlotResponse(slot, tables);
    },

    async listSlots(user, query) {
      assertStaff(user);
      const filters = validateListSlotsQuery(query);
      const date = filters.date ?? todayInZone(timeZone, now());
      const { meal } = filters;
      const slots = (await slotDao.listByDate(date)).filter((s) => !meal || s.meal === meal);
      const tablesBySlot = await tablesGroupedBySlot(slots);
      const result = slots.map((slot) => toSlotResponse(slot, tablesBySlot.get(slot.id)));
      return { date, meal, slots: result };
    },

    /** MH-12: occupancy monitoring for staff. */
    async listOccupancy(user, query) {
      assertStaff(user);
      const { date } = validateListSlotsQuery(query);
      const dateToUse = date ?? todayInZone(timeZone, now());

      // Ottieni tutti gli slot per la data specificata
      const slots = await slotDao.listByDate(dateToUse);

      // Ottieni le informazioni di occupazione per ogni slot
      const occupancyData = await slotDao.getOccupancyForDate(dateToUse);

      // Mappa i dati di occupazione per ogni slot
      const slotsWithOccupancy = slots.map((slot) => {
        const slotOccupancy = occupancyData.find((o) => o.slotId === slot.id);
        const tables = slotOccupancy?.tables || [];

        // Calcola il totale dei posti, prenotati e disponibili
        const configuredSeats = tables.reduce((sum, table) => sum + table.seats, 0);
        const bookedSeats = tables.reduce((sum, table) => sum + (table.booked || 0), 0);
        const remainingSeats = configuredSeats - bookedSeats;

        return {
          id: slot.id,
          date: slot.date,
          startTime: slot.start_time,
          endTime: slot.end_time,
          meal: slot.meal,
          status: slot.status,
          configuredSeats,
          bookedSeats,
          remainingSeats,
          tables: tables.map((table) => (
            {
              tableId: table.tableId,
              tableLabel: table.tableLabel,
              seats: table.seats,
              booked: table.booked || 0,
            }
          )),
        };
      });

      return { date: dateToUse, slots: slotsWithOccupancy };
    },

    /**
     * MH-07: staff availability (`{ staff: true }`) includes slots that start
     * within the hikers' two-hour cut-off, but never slots that already started.
     */
    async listAvailableSlots(query, { staff = false } = {}) {
      const { date, meal, partySize } = validateSlotsQuery(query);
      const currentTime = now();
      const lateOptions = staff
        ? { timeZone, now: currentTime, leadMs: 0 }
        : { timeZone, now: currentTime };
      const slots = (await slotDao.listByDate(date)).filter(
        (slot) =>
          slot.status === 'available' &&
          slot.meal === meal &&
          !isSlotTooLate(slot, lateOptions)
      );
      const tablesBySlot = await tablesGroupedBySlot(slots);
      const result = [];

      for (const slot of slots) {
        const tables = tablesBySlot.get(slot.id);
        if (!canSeat(partySize, tables)) continue;

        result.push({
          id: slot.id,
          startTime: slot.start_time,
          endTime: slot.end_time,
          meal: slot.meal,
          availableSeats: freeSeats(tables),
          tables: publicTables(tables),
        });
      }

      result.sort((a, b) => a.startTime.localeCompare(b.startTime) || a.id - b.id);
      return { date, meal, partySize, slots: result };
    },

    async getSeating(slotIdRaw, query, { staff = false } = {}) {
      const { partySize } = validateSeatingQuery(query);
      const slot = await loadSlot(slotIdRaw);

      // MH-07 (#35): staff may seat a party until the slot starts.
      assertSlotOpen(slot, {
        timeZone,
        now: now(),
        ...(staff ? { leadMs: 0 } : {}),
      });

      const tables = await slotDao.getTablesWithFreeForSlot(slot.id);
      const seating = seatOrFail(partySize, tables);

      const requiresConfirmation = seating.fit === 'split';
      const response = {
        slotId: slot.id,
        startTime: slot.start_time,
        endTime: slot.end_time,
        partySize,
        fit: seating.fit,
        requiresConfirmation,
        seatAssignments: seating.assignments,
        availableSeats: freeSeats(tables),
        tables: publicTables(tables),
      };
      if (requiresConfirmation) {
        response.confirmation = {
          code: 'GROUP_SPLIT',
          message:
            'There is no single table for the whole group. The party will be split across tables.',
        };
      }
      return response;
    },

    /** MH-09: what the copy would do, without changing anything. */
    async previewWeeklyCopy(user, body) {
      assertStaff(user);
      const { source, target } = parseWeeklyCopy(body);
      // Plain reads, no transaction: the preview must not hold the global write
      // lock. copyWeeklySchedule re-checks everything and rejects a stale preview.
      const week = await loadWeeklyCopy(db, source, target);
      return {
        sourceCount: week.sourceSlots.length,
        targetCount: week.targetSlots.length,
        sourceDays: new Set(week.sourceSlots.map(slot => slot.date)).size,
        sourceSlotIds: week.sourceSlots.map(slot => slot.id),
        targetSlotIds: week.targetSlots.map(slot => slot.id),
        revision: week.revision,
      };
    },

    /**
     * MH-09: copies every slot of the source week (Monday to Sunday), with its
     * tables, into the destination week, replacing the destination schedule.
     * The request is validated before the transaction opens; the database checks
     * run inside it, where the advisory lock keeps bookings out until it commits.
     */
    async copyWeeklySchedule(user, body) {
      assertStaff(user);
      const { source, target } = parseWeeklyCopy(body);
      return db.transaction(async exec => {
        const week = await loadWeeklyCopy(exec, source, target);
        assertPreviewCurrent(body, week);
        await slotDao.clearSlotsByDateRange(exec, target[0], target[6]);
        for (const src of week.sourceSlots) {
          const id = await slotDao.createSlot(exec, {
            date: target[source.indexOf(src.date)],
            startTime: src.start_time,
            endTime: src.end_time,
            mealId: src.meal_id,
            status: src.status,
          });
          for (const table of week.tableSets.get(src.id) ?? []) {
            await slotDao.addTableToSlot(exec, id, table.tableId, table.seats);
          }
        }
        return { targetWeekStart: target[0], copiedCount: week.sourceSlots.length };
      });
    },
  };
}
