import { vi } from 'vitest';
import { createSlotService } from '../../src/services/slotService.js';

export const SLOT_TIME_ZONE = 'Europe/Rome';
// 09:00 in Rome on 2026-08-14.
export const FIXED_NOW = new Date('2026-08-14T07:00:00.000Z');

export const mockStaff = { id: 1, displayName: 'Warden Staff', role: 'warden' };
export const mockHiker = { id: 10, displayName: 'Mario Rossi', role: 'hiker' };

const SLOT_DAO_METHODS = [
  'listByDate', 'listByDateRange',
  'getTablesWithFreeForSlot', 'getTablesWithFreeForSlots',
  'getTableSetForSlot', 'getTableSetForSlots',
  'findById', 'findMealAt', 'findMealByType',
  'createSlot', 'clearSlotsByDateRange', 'addTableToSlot',
  'findTableByLabel', 'createTable', 'deleteTable', 'listTables',
  'listTimePatterns', 'hasAnyConfirmedBookingInRange',
];

/**
 * A slot service wired to a fully mocked slot DAO, a db whose transaction runs
 * the callback with that same DAO, the hut's time zone and a fixed clock.
 */
export function setupSlotService() {
  const slotDao = Object.fromEntries(SLOT_DAO_METHODS.map((name) => [name, vi.fn()]));
  const db = { transaction: vi.fn(async (callback) => callback(slotDao)) };
  const slotService = createSlotService({ slotDao, db, timeZone: SLOT_TIME_ZONE, now: () => FIXED_NOW });
  return { slotDao, db, slotService };
}
