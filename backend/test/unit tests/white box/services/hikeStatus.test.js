import { describe, it, expect } from 'vitest';
import {
  projectHikeStatus,
  HIKE_STATUS,
  ON_TRAIL_STATUSES,
  CLOSED_STATUSES,
} from '../../../../src/services/hikeStatus.js';

describe('hikeStatus - White-Box Tests', () => {
  describe('nowLocal guard branch', () => {
    it('throws TypeError immediately before reading hike fields if nowLocal fails isLocalDateTime', () => {
      expect(() => projectHikeStatus({}, 'bad-now')).toThrow(TypeError);
      expect(() => projectHikeStatus(undefined, undefined)).toThrow(TypeError);
    });
  });

  describe('hasReadableTimes branches', () => {
    const nowLocal = '2026-08-14T11:00';

    it('returns undefined when departureAt or expectedReturnAt is not a valid local datetime', () => {
      expect(
        projectHikeStatus(
          { departureAt: '2026-08-14', expectedReturnAt: '2026-08-14T15:00', completedAt: null },
          nowLocal
        )
      ).toBeUndefined();

      expect(
        projectHikeStatus(
          { departureAt: '2026-08-14T09:00', expectedReturnAt: '15:00', completedAt: null },
          nowLocal
        )
      ).toBeUndefined();
    });

    it('accepts completedAt as null or undefined, and rejects non-null invalid completedAt', () => {
      expect(
        projectHikeStatus(
          { departureAt: '2026-08-14T09:00', expectedReturnAt: '2026-08-14T15:00', completedAt: null },
          nowLocal
        )
      ).toBe(HIKE_STATUS.ACTIVE);

      expect(
        projectHikeStatus(
          { departureAt: '2026-08-14T09:00', expectedReturnAt: '2026-08-14T15:00' },
          nowLocal
        )
      ).toBe(HIKE_STATUS.ACTIVE);

      expect(
        projectHikeStatus(
          {
            departureAt: '2026-08-14T09:00',
            expectedReturnAt: '2026-08-14T15:00',
            completedAt: 'not-a-date',
          },
          nowLocal
        )
      ).toBeUndefined();
    });
  });

  describe('completedAt != null and timeline comparison branches', () => {
    it('takes CANCELLED branch when completedAt < departureAt', () => {
      const status = projectHikeStatus(
        {
          departureAt: '2026-08-14T10:00',
          expectedReturnAt: '2026-08-14T16:00',
          completedAt: '2026-08-14T09:59',
        },
        '2026-08-14T20:00'
      );
      expect(status).toBe(HIKE_STATUS.CANCELLED);
      expect(CLOSED_STATUSES).toContain(status);
    });

    it('takes COMPLETED branch when completedAt >= departureAt', () => {
      const equalBoundary = projectHikeStatus(
        {
          departureAt: '2026-08-14T10:00',
          expectedReturnAt: '2026-08-14T16:00',
          completedAt: '2026-08-14T10:00',
        },
        '2026-08-14T05:00'
      );
      const laterClosure = projectHikeStatus(
        {
          departureAt: '2026-08-14T10:00',
          expectedReturnAt: '2026-08-14T16:00',
          completedAt: '2026-08-14T12:30',
        },
        '2026-08-14T05:00'
      );

      expect(equalBoundary).toBe(HIKE_STATUS.COMPLETED);
      expect(laterClosure).toBe(HIKE_STATUS.COMPLETED);
    });

    it('evaluates sequential branches nowLocal < departureAt, nowLocal < expectedReturnAt, and fallback OVERDUE', () => {
      const base = {
        departureAt: '2026-08-14T10:00',
        expectedReturnAt: '2026-08-14T14:00',
        completedAt: null,
      };

      const planned = projectHikeStatus(base, '2026-08-14T09:59');
      const active = projectHikeStatus(base, '2026-08-14T10:00');
      const overdueAtBoundary = projectHikeStatus(base, '2026-08-14T14:00');

      expect(planned).toBe(HIKE_STATUS.PLANNED);
      expect(active).toBe(HIKE_STATUS.ACTIVE);
      expect(ON_TRAIL_STATUSES).toContain(active);
      expect(overdueAtBoundary).toBe(HIKE_STATUS.OVERDUE);
      expect(ON_TRAIL_STATUSES).toContain(overdueAtBoundary);
    });
  });
});