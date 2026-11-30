import { createExecutorOf } from './executor.js';
import { AppError } from '../errors/AppError.js';

/**
 * MH-20-02 (Jenisse) — STUB.
 *
 * Signatures are locked by the MH-20 handoff (contract B.2): implement the
 * bodies (hikes + hike_passages + predefined_hikes(_passages) SQL) without
 * changing these names or shapes, and the service layer keeps working.
 * Until then every call reports 500 with this marker so it is obvious the
 * persistence layer is missing, not a bug.
 */
function notImplemented() {
  return new AppError(500, 'Internal Server Error', 'Hike persistence is not implemented yet (MH-20-02).', 'HIKE_PERSISTENCE_NOT_READY');
}

/**
 * Contract B.2:
 * - createHike(exec, { hikerId, destination, routeDescription,
 *     departureDate, departureTime, returnDate, returnTime, createdAt,
 *     passages: [{ name, description? }, ...] })
 *   → the re-read row { id, hikerId, destination, routeDescription,
 *     departureDate, departureTime, returnDate, returnTime, status, createdAt }
 *   (must run inside the transaction; passages in one atomic write)
 * - listByHiker(exec, hikerId) → [{ ...hike, passages (ordered by position) }] ORDER BY id DESC
 * - findById(exec, hikeId)    → { ...hike, passages (ordered by position) } | null
 * - listCatalogue(exec)       → [{ id, destination, routeDescription, passages (ordered) }] ([] when empty)
 */
export function createHikeDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    async createHike(...args) {
      executorOf(args);
      throw notImplemented();
    },

    async listByHiker(...args) {
      executorOf(args);
      throw notImplemented();
    },

    async findById(...args) {
      executorOf(args);
      throw notImplemented();
    },

    async listCatalogue(...args) {
      executorOf(args);
      throw notImplemented();
    },
  };
}
