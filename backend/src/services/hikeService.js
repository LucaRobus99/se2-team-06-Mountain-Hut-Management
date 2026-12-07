import { ConflictError, NotFoundError, UnprocessableEntityError, UnauthorizedError } from '../errors/AppError.js';
import { runInTransaction } from './bookingCore.js';
import { validateHikeInput } from './hikeValidation.js';
import { isInPast } from '../utils/hutTime.js';
import { EXPECTED, invalid, invalidFields, parsePositiveInt } from '../utils/validation.js';

const HUT_NAME = 'Edelweiss Hut';

/**
 * MH-20: planned-hike registrations, one hiker at a time.
 *
 * The DAO is ownership-agnostic: a hike that does not exist or belongs to
 * another hiker always reads as a plain 404, never as "exists but not yours".
 * `id`, `hikerId`, `status`, `completedAt` and `createdAt` are never taken
 * from the request body — ownership comes from the session, timestamps come
 * from the DB default / injected clock.
 */
export function createHikeService({ hikeDao, predefinedHikeDao, db, timeZone, now = () => new Date() }) {
  function assertUser(user) {
    if (!user || !user.id) {
      throw new UnauthorizedError('Authentication required.', 'UNAUTHENTICATED');
    }
  }

  /** Response shape of contract C.3: internal columns stay hidden. */
  function toResponse(hike) {
    const passages = (hike.passagePoints ?? []).map((point) => ({ name: point }));
    return {
      id: hike.id,
      destination: hike.destination,
      departureLocation: hike.departureLocation ?? null,
      routeDescription: hike.routeDescription,
      departureDate: hike.departureAt.split('T')[0],
      departureTime: hike.departureAt.split('T')[1],
      returnDate: hike.expectedReturnAt.split('T')[0],
      returnTime: hike.expectedReturnAt.split('T')[1],
      status: hike.completedAt ? 'completed' : 'planned',
      passages,
    };
  }

  /** Splits the combined timestamp back into date + time for `isInPast`. */
  function splitTimestamp(ts) {
    const [date, time] = ts.split('T');
    return { date, time };
  }

  return {
    /** MH-20-03: register a planned hike under the authenticated account. */
    async registerHike(user, body) {
      assertUser(user);
      const data = validateHikeInput(body);

      // Professore: no deadline, but it must be before the hike begins.
      const { date: depDate, time: depTime } = splitTimestamp(data.departureAt);
      if (isInPast(depDate, depTime, { timeZone, now: now() })) {
        throw new UnprocessableEntityError('Hike departure is in the past.', 'HIKE_TOO_LATE');
      }

      const created = await runInTransaction(db, async (tx) => {
        // Check for overlap with any active hike of this hiker.
        const existing = await hikeDao.findOverlappingActive(tx, user.id, data.departureAt, data.expectedReturnAt);
        if (existing) {
          throw new ConflictError('Hike time overlaps with an existing registration.', 'HIKE_OVERLAP');
        }
        return hikeDao.createHike(tx, {
          hikerId: user.id,
          destination: data.destination,
          // New registrations always start at the hut, even for legacy clients.
          departureLocation: HUT_NAME,
          route: data.routeDescription,
          departureAt: data.departureAt,
          expectedReturnAt: data.expectedReturnAt,
          passagePoints: data.passagePoints,
        });
      });

      return toResponse(created);
    },

    /** MH-20-05: the current hiker's registrations, newest departure first. */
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
      const items = await predefinedHikeDao.listAll();
      return items.map((item) => ({
        id: item.id,
        destination: item.destination,
        departureLocation: HUT_NAME,
        routeDescription: item.route,
        passages: item.passagePoints.map((point) => ({ name: point })),
        estimatedDurationMin: item.estimatedDurationMin,
      }));
    },
  };
}
