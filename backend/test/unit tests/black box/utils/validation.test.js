import { describe, it, expect } from 'vitest';
import {
  isMissing,
  isPositiveInt,
  parsePositiveInt,
  isValidDate,
  isValidTime,
  isValidEmail,
  isValidPhone,
  EXPECTED,
  required,
  invalid,
  tooLong,
  unknown,
  invalidFields,
} from '../../../../src/utils/validation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('Validation Utils - Black-Box Tests', () => {
  describe('isMissing', () => {
    it('should identify missing or empty values correctly', () => {
      expect(isMissing(undefined)).toBe(true);
      expect(isMissing(null)).toBe(true);
      expect(isMissing('')).toBe(true);
      expect(isMissing(0)).toBe(false);
      expect(isMissing(false)).toBe(false);
      expect(isMissing('hello')).toBe(false);
    });
  });

  describe('isPositiveInt', () => {
    it('should accept only valid positive numbers', () => {
      expect(isPositiveInt(1)).toBe(true);
      expect(isPositiveInt(100)).toBe(true);
      expect(isPositiveInt(0)).toBe(false);
      expect(isPositiveInt(-5)).toBe(false);
      expect(isPositiveInt(3.14)).toBe(false);
      expect(isPositiveInt('5')).toBe(false);
    });
  });

  describe('parsePositiveInt', () => {
    it('should parse positive integers from numbers or numeric strings', () => {
      expect(parsePositiveInt(42)).toBe(42);
      expect(parsePositiveInt('42')).toBe(42);
      expect(parsePositiveInt('   15   ')).toBe(15);
      expect(parsePositiveInt(0)).toBeNull();
      expect(parsePositiveInt('0')).toBeNull();
      expect(parsePositiveInt(-5)).toBeNull();
      expect(parsePositiveInt(3.14)).toBeNull();
      expect(parsePositiveInt('-10')).toBeNull();
      expect(parsePositiveInt('abc')).toBeNull();
      expect(parsePositiveInt(null)).toBeNull();
    });
  });

  describe('isValidDate', () => {
    it('should validate standard YYYY-MM-DD date strings', () => {
      expect(isValidDate('2026-08-14')).toBe(true);
      expect(isValidDate('2024-02-29')).toBe(true);
      expect(isValidDate('2026-02-31')).toBe(false);
      expect(isValidDate('26-08-14')).toBe(false);
      expect(isValidDate('2026/08/14')).toBe(false);
      expect(isValidDate(null)).toBe(false);
    });
  });

  describe('isValidTime', () => {
    it('should validate HH:MM time strings format and ranges', () => {
      expect(isValidTime('00:00')).toBe(true);
      expect(isValidTime('12:30')).toBe(true);
      expect(isValidTime('23:59')).toBe(true);
      expect(isValidTime('24:00')).toBe(false);
      expect(isValidTime('12:60')).toBe(false);
      expect(isValidTime('9:30')).toBe(false);
      expect(isValidTime(null)).toBe(false);
    });
  });

  describe('isValidEmail', () => {
    it('should validate email structure correctness', () => {
      expect(isValidEmail('user@example.com')).toBe(true);
      expect(isValidEmail('name.surname@sub.domain.org')).toBe(true);
      expect(isValidEmail('plain-string')).toBe(false);
      expect(isValidEmail('missing-domain@')).toBe(false);
      expect(isValidEmail('@missing-user.com')).toBe(false);
      expect(isValidEmail('a b@example.com')).toBe(false);
      expect(isValidEmail('a@b@example.com')).toBe(false);
      expect(isValidEmail('a@.com')).toBe(false);
      expect(isValidEmail('a@com.')).toBe(false);
      expect(isValidEmail(null)).toBe(false);
    });
  });

  describe('isValidPhone', () => {
    it('should accept international phone numbers with formatting characters and at least 6 digits', () => {
      expect(isValidPhone('+39 340 123 4567')).toBe(true);
      expect(isValidPhone('(555) 123-4567')).toBe(true);
      expect(isValidPhone('123.456')).toBe(true);
    });

    it('should reject short, malformed, or non-string phone numbers', () => {
      expect(isValidPhone('12345')).toBe(false);
      expect(isValidPhone('+39 12-3')).toBe(false);
      expect(isValidPhone('+39 abc123456')).toBe(false);
      expect(isValidPhone('')).toBe(false);
      expect(isValidPhone(null)).toBe(false);
    });
  });

  describe('Validation Error Builders & EXPECTED', () => {
    it('should construct consistent field error objects and ValidationError', () => {
      expect(EXPECTED.email).toBe('a valid email address');

      expect(required('name')).toEqual({
        field: 'name',
        rule: 'required',
        message: 'name is required.',
      });

      expect(invalid('guests', EXPECTED.positiveInt)).toEqual({
        field: 'guests',
        rule: 'invalid',
        message: 'guests must be a positive integer.',
      });

      expect(tooLong('notes', 200)).toEqual({
        field: 'notes',
        rule: 'too_long',
        message: 'notes must be at most 200 characters.',
      });

      expect(unknown('extra')).toEqual({
        field: 'extra',
        rule: 'unknown',
        message: 'extra is not allowed.',
      });

      const details = [required('name'), invalid('date', EXPECTED.date)];
      const err = invalidFields(details);
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.details).toEqual(details);
    });
  });
});