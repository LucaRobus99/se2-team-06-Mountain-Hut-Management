import { NotFoundError, UnauthorizedError } from '../errors/AppError.js';
import { runInTransaction } from './bookingCore.js';
import { validateHikeInput } from './hikeValidation.js';
import { EXPECTED, invalid, invalidFields, parsePositiveInt } from '../utils/validation.js';

/**
 * MH-20: planned-hike registrations, one hiker at a time.
 *
 * The DAO is ownership-agnostic (contract B.2 of the MH-20 handoff); the
 * service enforces it: a hike that does not exist or belongs to another
 * hiker always reads as a plain 404, never as "exists but not yours".
 * `id`, `hikerId`, `status` and `createdAt` are never taken from the
 * request body: ownership comes from the session, the status is the fixed
 * 'planned' default of the schema and the stamp uses the injected clock.
 */
export function createHikeService({ hikeDao, db, now = () => new Date() }) {
  function assertUser(user) {
    if (!user || !user.id) {
      throw new UnauthorizedError('Authentication required.', 'UNAUTHENTICATED');
    }
  }

  /** Response shape of contract C.3: `createdAt` stays internal. */
  function toResponse(hike) {
    return {
      id: hike.id,
      destination: hike.destination,
      routeDescription: hike.routeDescription,
      departureDate: hike.departureDate,
      departureTime: hike.departureTime,
      returnDate: hike.returnDate,
      returnTime: hike.returnTime,
      status: hike.status,
      passages: (hike.passages ?? []).map((passage) => (passage.description
        ? { name: passage.name, description: passage.description }
        : { name: passage.name })),
    };
  }

  return {
    /** MH-20-03: register a planned hike under the authenticated account. */
    async registerHike(user, body) {
      assertUser(user);
      const data = validateHikeInput(body);

      const created = await runInTransaction(db, async (tx) => {
        return hikeDao.createHike(tx, {
          ...data,
          hikerId: user.id,
          createdAt: now().toISOString(),
        });
      });

      return toResponse(created);
    },

    /** MH-20-05: the current hiker's registrations, newest first. */
    async listMyHikes(user) {
      assertUser(user);
      const hikes = await hikeDao.listByHiker(user.id);
      return hikes.map(toResponse);
    },

    /** MH-20-05: one registration; foreign or missing hikes read as 404. */
    async getHike(user, rawHikeId) {
      assertUser(user);
      const hikeId = parsePositiveInt(rawHikeId);
      if (hikeId === null) {
        throw invalidFields([invalid('hikeId', EXPECTED.positiveInt)]);
      }

      const hike = await hikeDao.findById(hikeId);
      if (!hike || hike.hikerId !== user.id) {
        throw new NotFoundError('Hike not found.');
      }

      return toResponse(hike);
    },

    /** MH-20-04: read-only catalogue of predefined hikes; no CRUD by design. */
    async listCatalogue() {
      const items = await hikeDao.listCatalogue();
      return items.map((item) => ({
        id: item.id,
        destination: item.destination,
        routeDescription: item.routeDescription,
        passages: toResponse({ passages: item.passages }).passages,
      }));
    },
  };
}
