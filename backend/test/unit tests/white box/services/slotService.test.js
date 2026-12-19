import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupSlotService, mockStaff, mockHiker } from '../../../helpers/slotServiceTestUtils.js';
import { rejectionOf } from '../../../helpers/rejectionOf.js';
import { createSlotService } from '../../../../src/services/slotService.js';
import {
  ValidationError,
  ForbiddenError,
  ConflictError,
  NotFoundError,
} from '../../../../src/errors/AppError.js';

describe('slotService - White-Box Tests', () => {
  let slotDao;
  let slotService;

  beforeEach(() => {
    ({ slotDao, slotService } = setupSlotService());
    if (!slotDao.listOccupancyByDateRange) {
      slotDao.listOccupancyByDateRange = vi.fn();
    }
  });

  describe('Internal Query Validation Branches (validateSlotsQuery)', () => {
    it('should report all missing query parameters at once', async () => {
      const err = await rejectionOf(slotService.listAvailableSlots({}));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details.map((d) => d.field)).toEqual(['date', 'meal', 'partySize']);
    });

    it('should trigger validateDate internal checks and fail for non-existent calendar dates (e.g., February 31st)', async () => {
      const err = await rejectionOf(slotService.listAvailableSlots({
        date: '2026-02-31',
        meal: 'lunch',
        partySize: '2',
      }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'date', rule: 'invalid' }),
        ])
      );
    });

    it('should validate partySize robustly handling various formats through validatePartySize branch', async () => {
      const err = await rejectionOf(slotService.listAvailableSlots({
        date: '2026-08-14',
        meal: 'lunch',
        partySize: '0',
      }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'partySize', rule: 'invalid' }),
        ])
      );
    });

    it('should validate meal format against allowed meals', async () => {
      const err = await rejectionOf(slotService.listAvailableSlots({
        date: '2026-08-14',
        meal: 'brunch',
        partySize: '2',
      }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'meal' }),
        ])
      );
    });

    it('should exclude slots that cannot seat partySize in listAvailableSlots', async () => {
      slotDao.listByDate.mockResolvedValueOnce([
        { id: 101, date: '2026-08-14', start_time: '12:00', end_time: '13:00', meal: 'lunch', status: 'available' },
      ]);
      slotDao.getTablesWithFreeForSlots.mockResolvedValueOnce([
        { slot_id: 101, id: 1, label: 'T1', seats: 4, free: 1 },
      ]);

      const res = await slotService.listAvailableSlots({
        date: '2026-08-14',
        meal: 'lunch',
        partySize: 3,
      });
      expect(res.slots).toEqual([]);
    });
  });

  describe('Internal Seating Query Validation Branches (validateSeatingQuery)', () => {
    it('should throw ValidationError if partySize is completely missing in seating query', async () => {
      slotDao.findById.mockResolvedValue({ id: 101, status: 'available' });

      const err = await rejectionOf(slotService.getSeating(101, {}));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'partySize', rule: 'required' }),
        ])
      );
    });

    it('should throw ValidationError if partySize is non-positive in seating query', async () => {
      const err = await rejectionOf(slotService.getSeating(101, { partySize: '-1' }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'partySize', rule: 'invalid' }),
        ])
      );
    });
  });

  describe('Staff Authentication and Authorization (assertStaff)', () => {
    it('should throw ForbiddenError when a non-staff user attempts to execute staff-only operations', async () => {
      await expect(slotService.getSlot(mockHiker, 101)).rejects.toThrow(ForbiddenError);
      await expect(slotService.listOccupancy(mockHiker, {})).rejects.toThrow(ForbiddenError);
      await expect(slotService.listCatalog(mockHiker)).rejects.toThrow(ForbiddenError);
      await expect(slotService.createCatalogTable(mockHiker, { tableIdentifier: 'T1', seats: 4 })).rejects.toThrow(ForbiddenError);
      await expect(slotService.deleteCatalogTable(mockHiker, 1)).rejects.toThrow(ForbiddenError);
      await expect(slotService.previewWeeklyCopy(mockHiker, {})).rejects.toThrow(ForbiddenError);
      await expect(slotService.copyWeeklySchedule(mockHiker, {})).rejects.toThrow(ForbiddenError);
    });

    it('should allow staff users to proceed past assertStaff check', async () => {
      slotDao.findById.mockResolvedValue({
        id: 101,
        date: '2026-08-14',
        start_time: '12:00',
        end_time: '13:00',
        status: 'available',
        meal: 'lunch',
      });
      slotDao.getTablesWithFreeForSlot.mockResolvedValue([]);

      const result = await slotService.getSlot(mockStaff, 101);
      expect(result.id).toBe(101);
    });
  });

  describe('Occupancy Monitoring Branches (listOccupancy)', () => {
    it('should fall back to todayInZone when query is undefined or date is nullish, and map rows', async () => {
      slotDao.listOccupancyByDateRange.mockResolvedValueOnce([
        { slotId: 7, capacity: 16, start_time: '18:00', end_time: '19:30', meal: 'dinner', status: 'available' },
      ]);

      const resUndefined = await slotService.listOccupancy(mockStaff);
      expect(slotDao.listOccupancyByDateRange).toHaveBeenCalledWith('2026-08-14', '2026-08-14');
      expect(resUndefined).toEqual({
        date: '2026-08-14',
        slots: [
          {
            id: 7,
            start_time: '18:00',
            end_time: '19:30',
            meal: 'dinner',
            status: 'available',
            configuredSeats: 16,
          },
        ],
      });

      slotDao.listOccupancyByDateRange.mockResolvedValueOnce([]);
      const resExplicit = await slotService.listOccupancy(mockStaff, { date: '2026-08-21' });
      expect(slotDao.listOccupancyByDateRange).toHaveBeenCalledWith('2026-08-21', '2026-08-21');
      expect(resExplicit).toEqual({ date: '2026-08-21', slots: [] });

      await expect(slotService.listOccupancy(mockStaff, { date: '2026-13-40' })).rejects.toThrow(
        ValidationError
      );
    });
  });

  describe('Internal CreateSlot Body Validation Branches (validateCreateSlotBody)', () => {
    it('should validate body structure and reject non-objects', async () => {
      const err = await rejectionOf(slotService.createSlot(mockStaff, ['not-an-object']));
      expect(err).toBeInstanceOf(ValidationError);
    });

    it('should detect invalid end times occurring before start times', async () => {
      const err = await rejectionOf(slotService.createSlot(mockStaff, {
        date: '2026-08-14',
        startTime: '14:00',
        endTime: '12:00',
        tables: [{ tableIdentifier: 'T1', seats: 4 }],
      }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'endTime' }),
        ])
      );
    });

    it('should validate table array items for conflicts, duplicates, length, and seats', async () => {
      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
          tables: [{ tableIdentifier: 'T1', tableLabel: 'T1', seats: 4 }],
        })
      ).rejects.toMatchObject({
        details: expect.arrayContaining([expect.objectContaining({ rule: 'conflict' })]),
      });

      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
          tables: [
            { tableIdentifier: 'T1', seats: 4 },
            { tableIdentifier: 'T1', seats: 4 },
          ],
        })
      ).rejects.toMatchObject({
        details: expect.arrayContaining([expect.objectContaining({ rule: 'duplicate' })]),
      });

      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
          tables: [{ tableIdentifier: 'x'.repeat(51), seats: 4 }],
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('Internal Past-Time and Overlap Safety Net Branches', () => {
    it('should throw ValidationError if attempting to create a slot in the past', async () => {
      slotDao.findMealByType.mockResolvedValue({ id: 2, meal_type: 'lunch' });

      const err = await rejectionOf(slotService.createSlot(mockStaff, {
        date: '2026-08-14',
        startTime: '05:00',
        endTime: '06:00',
        meal: 'lunch',
        tables: [{ tableIdentifier: 'T1', seats: 4 }],
      }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ rule: 'past' }),
        ])
      );
    });

    it('should suggest endTime when starting before an existing slot and startTime when starting inside', async () => {
      slotDao.findMealByType.mockResolvedValue({ id: 2, meal_type: 'lunch' });
      slotDao.listByDate.mockResolvedValue([
        { id: 10, start_time: '12:00', end_time: '13:00' },
        { id: 11, start_time: '13:00', end_time: '14:00' },
      ]);

      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '11:00',
          endTime: '12:30',
          meal: 'lunch',
        })
      ).rejects.toMatchObject({
        code: 'SLOT_OVERLAP',
        details: [expect.objectContaining({ field: 'endTime', suggestedEndTime: '12:00' })],
      });

      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:15',
          endTime: '13:15',
          meal: 'lunch',
        })
      ).rejects.toMatchObject({
        code: 'SLOT_OVERLAP',
        details: [expect.objectContaining({ field: 'startTime', suggestedStartTime: '14:00' })],
      });
    });

    it('should catch database-level overlap errors in transaction safety net and rethrow unrelated errors', async () => {
      slotDao.findMealByType.mockResolvedValue({ id: 2, meal_type: 'lunch' });
      slotDao.listByDate.mockResolvedValue([]);
      slotDao.createSlot.mockRejectedValueOnce(new Error('sqlite error: overlaps another slot'));

      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
          tables: [{ tableIdentifier: 'T1', seats: 4 }],
        })
      ).rejects.toMatchObject({ code: 'SLOT_OVERLAP' });

      const dbDown = new Error('connection refused');
      slotDao.createSlot.mockRejectedValueOnce(dbDown);
      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
        })
      ).rejects.toBe(dbDown);

      slotDao.findMealByType.mockResolvedValueOnce(null);
      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
        })
      ).rejects.toBeInstanceOf(ValidationError);
    });

    it('should execute doCreate directly when db has no transaction method', async () => {
      const serviceWithoutTx = createSlotService({
        slotDao,
        db: null,
        timeZone: 'Europe/Rome',
        now: () => new Date('2026-08-14T08:00:00Z'),
      });

      slotDao.findMealByType.mockResolvedValue({ id: 2, meal_type: 'lunch' });
      slotDao.listByDate.mockResolvedValue([]);
      slotDao.findTableByLabel.mockResolvedValue({ id: 1, seats: 4 });
      slotDao.createSlot.mockResolvedValue(202);
      slotDao.addTableToSlot.mockResolvedValue();
      slotDao.findById.mockResolvedValue({
        id: 202,
        date: '2026-08-14',
        start_time: '12:00',
        end_time: '13:00',
        status: 'available',
        meal: 'lunch',
      });
      slotDao.getTablesWithFreeForSlot.mockResolvedValue([]);

      const created = await serviceWithoutTx.createSlot(mockStaff, {
        date: '2026-08-14',
        startTime: '12:00',
        endTime: '13:00',
        meal: 'lunch',
        tables: [{ tableIdentifier: 'T1', seats: 4 }],
      });
      expect(created.id).toBe(202);
    });
  });

  describe('Internal Table Validation Branches (validateCreateSlotBody)', () => {
    it('should reject requests providing both tables and copyTablesFromSlotId (conflict)', async () => {
      const err = await rejectionOf(slotService.createSlot(mockStaff, {
        date: '2026-08-14',
        startTime: '12:00',
        endTime: '13:00',
        meal: 'lunch',
        tables: [{ tableIdentifier: 'T1', seats: 4 }],
        copyTablesFromSlotId: 50,
      }));
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'tables', rule: 'conflict' }),
        ])
      );
    });

    it('should reject when existing table capacity differs from catalog', async () => {
      slotDao.findMealByType.mockResolvedValue({ id: 2, meal_type: 'lunch' });
      slotDao.listByDate.mockResolvedValue([]);
      slotDao.createSlot.mockResolvedValue(105);
      slotDao.findTableByLabel.mockResolvedValue({ id: 1, seats: 4 });

      await expect(
        slotService.createSlot(mockStaff, {
          date: '2026-08-14',
          startTime: '12:00',
          endTime: '13:00',
          meal: 'lunch',
          tables: [{ tableIdentifier: 'T1', seats: 6 }],
        })
      ).rejects.toMatchObject({ code: 'TABLE_CAPACITY_MISMATCH' });
    });
  });

  describe('Catalog & Weekly Copy White-Box Branches', () => {
    it('should handle catalog CRUD and validation/conflict branches', async () => {
      slotDao.listTables.mockResolvedValue([{ id: 1, label: 'T1', seats: 4 }]);
      slotDao.listTimePatterns.mockResolvedValue([{ id: 10, meal: 'lunch' }]);

      const catalog = await slotService.listCatalog(mockStaff);
      expect(catalog).toEqual({
        tables: [{ tableId: 1, tableIdentifier: 'T1', seats: 4, removable: true }],
        timePatterns: [{ id: 10, meal: 'lunch' }],
      });

      await expect(
        slotService.createCatalogTable(mockStaff, { tableIdentifier: 'a'.repeat(51), seats: 4 })
      ).rejects.toThrow(ValidationError);

      await expect(
        slotService.createCatalogTable(mockStaff, { tableIdentifier: 'T1', seats: 0 })
      ).rejects.toThrow(ValidationError);

      slotDao.findTableByLabel.mockResolvedValueOnce({ id: 1, label: 'T1', seats: 4 });
      await expect(
        slotService.createCatalogTable(mockStaff, { tableIdentifier: 'T1', seats: 4 })
      ).rejects.toMatchObject({ code: 'TABLE_ALREADY_EXISTS' });

      slotDao.findTableByLabel.mockResolvedValueOnce(null);
      slotDao.createTable.mockResolvedValueOnce(2);
      await expect(
        slotService.createCatalogTable(mockStaff, { tableIdentifier: ' T2 ', seats: 6 })
      ).resolves.toEqual({ tableId: 2, tableIdentifier: 'T2', seats: 6 });

      await expect(slotService.deleteCatalogTable(mockStaff, 2147483648)).rejects.toThrow(ValidationError);

      slotDao.deleteTable.mockResolvedValueOnce(false);
      await expect(slotService.deleteCatalogTable(mockStaff, 99)).rejects.toThrow(NotFoundError);

      const unexpectedError = new Error('deadlock detected');
      slotDao.deleteTable.mockRejectedValueOnce(unexpectedError);
      await expect(slotService.deleteCatalogTable(mockStaff, 1)).rejects.toBe(unexpectedError);

      slotDao.deleteTable.mockRejectedValueOnce(Object.assign(new Error('fk'), { code: '23503' }));
      await expect(slotService.deleteCatalogTable(mockStaff, 1)).rejects.toMatchObject({ code: 'TABLE_IN_USE' });

      slotDao.deleteTable.mockResolvedValueOnce(true);
      await expect(slotService.deleteCatalogTable(mockStaff, 1)).resolves.toBeUndefined();
    });

    it('should cover weekly copy validation, conflicts, stale preview, missing tableSets and copy execution', async () => {
      await expect(slotService.previewWeeklyCopy(mockStaff, {})).rejects.toThrow(ValidationError);
      await expect(
        slotService.previewWeeklyCopy(mockStaff, { sourceWeekStart: '2026-08-18', targetWeekStart: '2026-08-24' })
      ).rejects.toThrow(ValidationError);
      await expect(
        slotService.previewWeeklyCopy(mockStaff, { sourceWeekStart: '2026-08-17', targetWeekStart: '2026-08-18' })
      ).rejects.toThrow(ValidationError);
      await expect(
        slotService.previewWeeklyCopy(mockStaff, { sourceWeekStart: '2026-08-17', targetWeekStart: '2026-08-14' })
      ).rejects.toThrow(ValidationError);
      await expect(
        slotService.previewWeeklyCopy(mockStaff, { sourceWeekStart: '2026-08-24', targetWeekStart: '2026-08-17' })
      ).rejects.toThrow(ValidationError);

      slotDao.listByDateRange.mockResolvedValueOnce([]);
      await expect(
        slotService.previewWeeklyCopy(mockStaff, { sourceWeekStart: '2026-08-17', targetWeekStart: '2026-08-24' })
      ).rejects.toThrow(ValidationError);

      slotDao.listByDateRange.mockResolvedValueOnce([
        { id: 10, date: '2026-08-17', start_time: '12:00', end_time: '13:00', meal_id: 2, status: 'available' },
      ]);
      slotDao.hasAnyConfirmedBookingInRange.mockResolvedValueOnce(true);
      await expect(
        slotService.previewWeeklyCopy(mockStaff, { sourceWeekStart: '2026-08-17', targetWeekStart: '2026-08-24' })
      ).rejects.toMatchObject({ code: 'WEEKLY_COPY_CONFLICT' });

      const srcSlots = [
        { id: 10, date: '2026-08-17', start_time: '12:00', end_time: '13:00', meal_id: 2, status: 'available' },
        { id: 11, date: '2026-08-18', start_time: '18:00', end_time: '19:00', meal_id: 4, status: 'available' },
      ];
      const tgtSlots = [
        { id: 20, date: '2026-08-24', start_time: '12:00', end_time: '13:00', meal_id: 2, status: 'available' },
      ];
      slotDao.hasAnyConfirmedBookingInRange.mockResolvedValue(false);
      slotDao.getTableSetForSlots.mockResolvedValue(new Map([[10, [{ tableId: 1, seats: 4 }]], [20, []]]));
      slotDao.clearSlotsByDateRange.mockResolvedValue();
      slotDao.createSlot.mockResolvedValue(30);
      slotDao.addTableToSlot.mockResolvedValue();

      slotDao.listByDateRange.mockResolvedValueOnce(srcSlots).mockResolvedValueOnce(tgtSlots);
      const preview = await slotService.previewWeeklyCopy(mockStaff, {
        sourceWeekStart: '2026-08-17',
        targetWeekStart: '2026-08-24',
      });
      expect(preview.sourceCount).toBe(2);
      expect(preview.targetCount).toBe(1);
      expect(preview.sourceDays).toBe(2);

      slotDao.listByDateRange.mockResolvedValueOnce(srcSlots).mockResolvedValueOnce(tgtSlots);
      await expect(
        slotService.copyWeeklySchedule(mockStaff, {
          sourceWeekStart: '2026-08-17',
          targetWeekStart: '2026-08-24',
          expectedSourceSlotIds: [999],
        })
      ).rejects.toMatchObject({ code: 'WEEKLY_COPY_CHANGED' });

      slotDao.listByDateRange.mockResolvedValueOnce(srcSlots).mockResolvedValueOnce(tgtSlots);
      await expect(
        slotService.copyWeeklySchedule(mockStaff, {
          sourceWeekStart: '2026-08-17',
          targetWeekStart: '2026-08-24',
          expectedTargetSlotIds: [],
        })
      ).rejects.toMatchObject({ code: 'WEEKLY_COPY_CHANGED' });

      slotDao.listByDateRange.mockResolvedValueOnce(srcSlots).mockResolvedValueOnce(tgtSlots);
      const copied = await slotService.copyWeeklySchedule(mockStaff, {
        sourceWeekStart: '2026-08-17',
        targetWeekStart: '2026-08-24',
        expectedRevision: preview.revision,
        expectedSourceSlotIds: [10, 11],
        expectedTargetSlotIds: [20],
      });
      expect(copied).toEqual({ targetWeekStart: '2026-08-24', copiedCount: 2 });
      expect(slotDao.addTableToSlot).toHaveBeenCalledTimes(1);
      expect(slotDao.addTableToSlot).toHaveBeenCalledWith(slotDao, 30, 1, 4);
    });
  });
});
