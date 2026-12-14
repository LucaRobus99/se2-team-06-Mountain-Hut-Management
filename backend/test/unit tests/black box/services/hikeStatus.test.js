import { describe, it, expect } from 'vitest';
import {
  projectHikeStatus,
  HIKE_STATUS,
  ON_TRAIL_STATUSES,
  CLOSED_STATUSES,
} from '../../../../src/services/hikeStatus.js';

describe('hikeStatus - Black-Box Tests', () => {
  it('exposes expected lifecycle constants and status groups', () => {
    expect(HIKE_STATUS).toEqual({
      PLANNED: 'planned',
      ACTIVE: 'active',
      OVERDUE: 'overdue',
      COMPLETED: 'completed',
      CANCELLED: 'cancelled',
    });
    expect(ON_TRAIL_STATUSES).toEqual(['active', 'overdue']);
    expect(CLOSED_STATUSES).toEqual(['completed', 'cancelled']);
  });

  it('classifies open hikes across planned, active, and overdue intervals using half-open boundaries', () => {
    const hike = {
      departureAt: '2026-08-14T09:00',
      expectedReturnAt: '2026-08-14T15:00',
      completedAt: null,
    };

    expect(projectHikeStatus(hike, '2026-08-14T08:59')).toBe(HIKE_STATUS.PLANNED);
    expect(projectHikeStatus(hike, '2026-08-14T09:00')).toBe(HIKE_STATUS.ACTIVE);
    expect(projectHikeStatus(hike, '2026-08-14T12:00')).toBe(HIKE_STATUS.ACTIVE);
    expect(projectHikeStatus(hike, '2026-08-14T15:00')).toBe(HIKE_STATUS.OVERDUE);
    expect(projectHikeStatus(hike, '2026-08-14T18:00')).toBe(HIKE_STATUS.OVERDUE);
  });

  it('classifies closed hikes as cancelled before departure and completed at/after departure regardless of clock', () => {
    const cancelledBeforeDeparture = {
      departureAt: '2026-08-14T09:00',
      expectedReturnAt: '2026-08-14T15:00',
      completedAt: '2026-08-14T08:30',
    };
    const completedAtDeparture = {
      departureAt: '2026-08-14T09:00',
      expectedReturnAt: '2026-08-14T15:00',
      completedAt: '2026-08-14T09:00',
    };
    const completedAfterReturn = {
      departureAt: '2026-08-14T09:00',
      expectedReturnAt: '2026-08-14T15:00',
      completedAt: '2026-08-14T16:10',
    };

    expect(projectHikeStatus(cancelledBeforeDeparture, '2026-08-14T12:00')).toBe(
      HIKE_STATUS.CANCELLED
    );
    expect(projectHikeStatus(completedAtDeparture, '2026-08-14T07:00')).toBe(
      HIKE_STATUS.COMPLETED
    );
    expect(projectHikeStatus(completedAfterReturn, '2026-08-14T07:00')).toBe(
      HIKE_STATUS.COMPLETED
    );
  });

  it('returns undefined when any stored hike timestamp is malformed or in non-local format', () => {
    const validNow = '2026-08-14T10:00';

    expect(
      projectHikeStatus(
        { departureAt: 'invalid', expectedReturnAt: '2026-08-14T15:00', completedAt: null },
        validNow
      )
    ).toBeUndefined();

    expect(
      projectHikeStatus(
        { departureAt: '2026-08-14T09:00', expectedReturnAt: 'bad', completedAt: null },
        validNow
      )
    ).toBeUndefined();

    expect(
      projectHikeStatus(
        {
          departureAt: '2026-08-14T09:00',
          expectedReturnAt: '2026-08-14T15:00',
          completedAt: '2026-08-14T08:00:00.000Z',
        },
        validNow
      )
    ).toBeUndefined();
  });

  it('throws TypeError when nowLocal is malformed', () => {
    const hike = {
      departureAt: '2026-08-14T09:00',
      expectedReturnAt: '2026-08-14T15:00',
      completedAt: null,
    };

    expect(() => projectHikeStatus(hike, '')).toThrow(TypeError);
    expect(() => projectHikeStatus(hike, '2026-08-14')).toThrow(TypeError);
    expect(() => projectHikeStatus(hike, null)).toThrow(TypeError);
  });
});