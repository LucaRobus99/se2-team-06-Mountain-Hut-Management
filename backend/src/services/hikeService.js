import { ConflictError, NotFoundError, UnprocessableEntityError, UnauthorizedError } from '../errors/AppError.js';
import { runInTransaction } from './bookingCore.js';
import { validateHikeInput } from './hikeValidation.js';
import { isInPast, localDateTimeInZone } from '../utils/hutTime.js';
import { projectHikeStatus, ON_TRAIL_STATUSES } from './hikeStatus.js';
import { EXPECTED, invalid, invalidFields, parsePositiveInt } from '../utils/validation.js';

const HUT_NAME = 'Edelweiss Hut';

/**
 * MH-20: planned-hike registrations, one hiker at a time.
 *
 * DAO reads are ownership-agnostic, so the service checks the owner: a hike
 * that does not exist or belongs to another hiker always reads as a plain
 * 404, never as "exists but not yours". The MH-22 completion write
 * (hikeDao.completeOwnedHike) enforces the owner itself, in SQL.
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

  /** The hut-local wall clock, read once per request (hikeStatus.js). */
  function clock() {
    return localDateTimeInZone(timeZone, now());
  }

  /**
   * A hike whose stored times cannot be read gets no status (hikeStatus.js).
   * Log it so the row can be found and fixed. Only the id and the time
   * columns are logged: no personal data.
   */
  function projectStatus(hike, nowLocal) {
    const status = projectHikeStatus(hike, nowLocal);
    if (status === undefined) {
      console.warn(`[hikeStatus] hike #${hike.id}: unreadable stored time, status left undefined`, {
        departureAt: hike.departureAt,
        expectedReturnAt: hike.expectedReturnAt,
        completedAt: hike.completedAt,
      });
    }
    return status;
  }

  /**
   * Response shape of contract C.3: internal columns stay hidden. `nowLocal`
   * is the request's clock, so every row of one response shares one "now".
   * `status` is undefined for a hike with unreadable times, so JSON
   * responses omit the key for that hike.
   */
  function toResponse(hike, nowLocal) {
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
      status: projectStatus(hike, nowLocal),
      // MH-22: stored hut-local closure time; null while the hike is open.
      completedAt: hike.completedAt ?? null,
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

      return toResponse(created, clock());
    },

    /** MH-20-05: the current hiker's registrations, newest departure first. */
    async listMyHikes(user) {
      assertUser(user);
      const hikes = await hikeDao.listByHiker(user.id);
      const nowLocal = clock();
      return hikes.map((hike) => toResponse(hike, nowLocal));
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

      return toResponse(hike, clock());
    },

    /**
     * MH-22: close the hiker's own hike. The closure time is the hut-local
     * "now"; a closure recorded before departure is a cancellation, at/after
     * it a safe arrival (projectHikeStatus decides). Already-closed hikes are
     * returned as-is (idempotent); foreign ids read as 404.
     */
    async completeHike(user, rawHikeId) {
      assertUser(user);
      const hikeId = parsePositiveInt(rawHikeId);
      if (hikeId === null) {
        throw invalidFields([invalid('hikeId', EXPECTED.positiveInt)]);
      }

      const nowLocal = clock();
      // One guarded write decides the race; read only to explain a no-op.
      const completed = await hikeDao.completeOwnedHike(hikeId, user.id, nowLocal);
      if (completed) return toResponse(completed, nowLocal);

      const found = await hikeDao.findById(hikeId);
      if (!found || found.hikerId !== user.id) {
        throw new NotFoundError('Hike not found.');
      }
      // The write skipped an owned hike that is still open: the SQL guard and
      // the checks above disagree. Never report that as a successful closure.
      if (found.completedAt == null) {
        throw new ConflictError('Hike could not be closed.', 'HIKE_NOT_CLOSED');
      }
      // Already closed: final state, returned unchanged (idempotent).
      return toResponse(found, nowLocal);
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

    /**
     * MH-21-03: staff view of the hikes currently on the trail (active or
     * overdue). One hut-local "now" is shared by every row so statuses in one
     * response are consistent. The DAO already returns only open hikes whose
     * departure has been reached, ordered by expected return; here we keep
     * only rows the clock can classify as on-trail and log+skip the rest, so a
     * single unreadable row never fails the list. Empty result => [].
     */
    async listActiveForStaff(user) {
      assertUser(user);
      const nowLocal = clock();
      const rows = await hikeDao.listActiveForStaff(nowLocal);
      const onTrail = [];
      for (const row of rows) {
        const status = projectHikeStatus(row, nowLocal);
        if (!ON_TRAIL_STATUSES.includes(status)) {
          console.warn(
            `[activeHikes] hike #${row.id}: not on trail (status=${status ?? 'unreadable'}); excluded from the staff list`,
            { departureAt: row.departureAt, expectedReturnAt: row.expectedReturnAt },
          );
          continue;
        }
        onTrail.push({
          ...toResponse(row, nowLocal),
          hikerName: row.hikerName,
          hikerPhone: row.hikerPhone ?? null,
          emergencyContact: row.emergencyContact ?? null,
        });
      }
      return onTrail;
    },
  };
}
