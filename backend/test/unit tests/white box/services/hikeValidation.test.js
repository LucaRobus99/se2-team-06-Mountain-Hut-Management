import { describe, it, expect } from 'vitest';
import {
  validateHikeInput,
  isValidDeparture,
  overlaps,
  MAX_DESTINATION_LENGTH,
  MAX_DEPARTURE_LOCATION_LENGTH,
} from '../../../../src/services/hikeValidation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

function collectErrors(fn) {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ValidationError);
    return err.details.map((d) => `${d.field}:${d.rule}`);
  }
  throw new Error('Expected ValidationError to be thrown');
}

describe('hikeValidation - White-Box Tests', () => {
  describe('isValidDeparture', () => {
    it('accepts valid YYYY-MM-DDTHH:MM calendar pairs and rejects invalid ones', () => {
      expect(isValidDeparture('2028-02-29T06:15')).toBe(true);
      expect(isValidDeparture('2027-02-29T06:15')).toBe(false);
      expect(isValidDeparture('2027-07-10T24:00')).toBe(false);
      expect(isValidDeparture('2027-07-10T08:60')).toBe(false);
      expect(isValidDeparture('2027-07-10 08:00')).toBe(false);
      expect(isValidDeparture(null)).toBe(false);
      expect(isValidDeparture(123)).toBe(false);
    });
  });

  describe('overlaps', () => {
    it('evaluates half-open intervals [aStart, aEnd) and [bStart, bEnd)', () => {
      // Touching boundaries do not overlap
      expect(overlaps('2027-07-10T08:00', '2027-07-10T12:00', '2027-07-10T12:00', '2027-07-10T15:00')).toBe(false);
      expect(overlaps('2027-07-10T12:00', '2027-07-10T15:00', '2027-07-10T08:00', '2027-07-10T12:00')).toBe(false);

      // Disjoint intervals
      expect(overlaps('2027-07-10T08:00', '2027-07-10T10:00', '2027-07-10T11:00', '2027-07-10T13:00')).toBe(false);

      // Overlapping intervals
      expect(overlaps('2027-07-10T08:00', '2027-07-10T12:00', '2027-07-10T11:00', '2027-07-10T14:00')).toBe(true);
      expect(overlaps('2027-07-10T09:00', '2027-07-10T11:00', '2027-07-10T08:00', '2027-07-10T12:00')).toBe(true);
    });
  });

  describe('validateHikeInput', () => {
    it('collects multiple field errors in a single ValidationError without short-circuiting', () => {
      const codes = collectErrors(() =>
        validateHikeInput({
          destination: 123,
          routeDescription: '',
          departureLocation: 456,
          departureAt: 'invalid',
          expectedReturnAt: 'bad-return',
          passagePoints: 'not-an-array',
        })
      );

      expect(codes).toEqual([
        'destination:invalid',
        'routeDescription:required',
        'departureLocation:invalid',
        'departureAt:invalid',
        'expectedReturnAt:invalid',
        'passagePoints:invalid',
      ]);
    });

    it('enforces exact max lengths and treats whitespace-only departureLocation as null', () => {
      const atMax = validateHikeInput({
        destination: 'd'.repeat(MAX_DESTINATION_LENGTH),
        departureLocation: '   ',
        routeDescription: 'r'.repeat(50),
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T10:00',
        passagePoints: ['p1'],
      });
      expect(atMax.destination).toHaveLength(MAX_DESTINATION_LENGTH);
      expect(atMax.departureLocation).toBeNull();

      const locMax = validateHikeInput({
        destination: 'Peak',
        departureLocation: 'l'.repeat(MAX_DEPARTURE_LOCATION_LENGTH),
        routeDescription: 'Route',
        departureAt: '2027-07-10T08:00',
        expectedReturnAt: '2027-07-10T10:00',
      });
      expect(locMax.departureLocation).toHaveLength(MAX_DEPARTURE_LOCATION_LENGTH);

      expect(
        collectErrors(() =>
          validateHikeInput({
            destination: 'x'.repeat(MAX_DESTINATION_LENGTH + 1),
            departureLocation: 'y'.repeat(MAX_DEPARTURE_LOCATION_LENGTH + 1),
            routeDescription: 'Route',
            departureAt: '2027-07-10T10:00',
            expectedReturnAt: '2027-07-10T10:00',
          })
        )
      ).toEqual([
        'destination:too_long',
        'departureLocation:too_long',
        'expectedReturnAt:invalid',
      ]);
    });

    it('reports indexed passagePoints[i] errors while keeping valid entries', () => {
      const codes = collectErrors(() =>
        validateHikeInput({
          destination: 'Peak',
          routeDescription: 'Route',
          departureAt: '2027-07-10T08:00',
          expectedReturnAt: '2027-07-10T10:00',
          passagePoints: ['Ok Point', '', null, '  '],
        })
      );

      expect(codes).toEqual([
        'passagePoints[1]:invalid',
        'passagePoints[2]:invalid',
        'passagePoints[3]:invalid',
      ]);
    });
  });
});