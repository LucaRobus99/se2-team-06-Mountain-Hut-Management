import { isLocalDateTime } from '../utils/hutTime.js';

/**
 * MH-20/21/22: hike lifecycle status, computed on every read and never stored
 * (MH-27 lets times change until completion, and time passing moves a hike
 * from planned to active to overdue).
 */
export const HIKE_STATUS = Object.freeze({
  PLANNED: 'planned',
  ACTIVE: 'active',
  OVERDUE: 'overdue',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
});

/** Statuses shown on the staff active-hike list (MH-21). */
export const ON_TRAIL_STATUSES = Object.freeze([HIKE_STATUS.ACTIVE, HIKE_STATUS.OVERDUE]);

/** Final statuses: no more edits (MH-27) and no notifications (MH-24/26). */
export const CLOSED_STATUSES = Object.freeze([HIKE_STATUS.COMPLETED, HIKE_STATUS.CANCELLED]);

/** Whether the hike's stored times are all readable (completedAt may be null). */
function hasReadableTimes({ departureAt, expectedReturnAt, completedAt }) {
  return isLocalDateTime(departureAt)
    && isLocalDateTime(expectedReturnAt)
    && (completedAt == null || isLocalDateTime(completedAt));
}

/**
 * The lifecycle status of a hike at hut-local time `nowLocal`.
 *
 * All times are hut-local 'YYYY-MM-DDTHH:MM' text (completed_at included), so
 * they compare as strings. Intervals are half-open: active from departureAt
 * (issue #53), overdue from expectedReturnAt. A completion recorded before
 * departure is a cancellation (MH-22 clarification); a closed hike is final
 * whatever the clock says.
 *
 * Must agree with hikeDao.listActiveForStaff: open and departure reached
 * ⇔ ON_TRAIL_STATUSES.
 *
 * @returns {string|undefined} a HIKE_STATUS value, or `undefined` when one of
 *   the hike's times is not in the stored format (e.g. a UTC ISO completedAt).
 *   A wrong format never yields a plausible but wrong status, and one bad row
 *   does not fail a whole list: the caller returns it without a status and
 *   logs it (hikeService.toResponse).
 * @throws {TypeError} only when `nowLocal` is malformed: that is a caller bug
 *   (it comes from localDateTimeInZone), not bad data.
 */
export function projectHikeStatus(hike, nowLocal) {
  if (!isLocalDateTime(nowLocal)) {
    throw new TypeError('nowLocal must be a hut-local YYYY-MM-DDTHH:MM string.');
  }
  if (!hasReadableTimes(hike)) return undefined;

  const { departureAt, expectedReturnAt, completedAt } = hike;
  if (completedAt != null) {
    return completedAt < departureAt ? HIKE_STATUS.CANCELLED : HIKE_STATUS.COMPLETED;
  }
  if (nowLocal < departureAt) return HIKE_STATUS.PLANNED;
  if (nowLocal < expectedReturnAt) return HIKE_STATUS.ACTIVE;
  return HIKE_STATUS.OVERDUE;
}
