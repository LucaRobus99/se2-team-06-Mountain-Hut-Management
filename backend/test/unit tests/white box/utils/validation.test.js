import { describe, it, expect } from 'vitest';
import {
  isMissing,
  isPositiveInt,
  parsePositiveInt,
  isValidDate,
  isValidTime,
  isValidEmail,
  isValidPhone,
  required,
  invalid,
  tooLong,
  unknown,
  invalidFields,
  EXPECTED,
} from '../../../../src/utils/validation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('Validation Utils - White-Box Tests', () => {
  describe('isMissing branch coverage', () => {
    it('evaluates undefined, null, empty string, and non-missing values', () => {
      expect(isMissing(undefined)).toBe(true);
      expect(isMissing(null)).toBe(true);
      expect(isMissing('')).toBe(true);
      expect(isMissing(0)).toBe(false);
      expect(isMissing(false)).toBe(false);
      expect(isMissing(' ')).toBe(false);
    });
  });

  describe('isPositiveInt & parsePositiveInt branch coverage', () => {
    it('evaluates integer and positive checks in isPositiveInt', () => {
      expect(isPositiveInt(1)).toBe(true);
      expect(isPositiveInt(0)).toBe(false);
      expect(isPositiveInt(-1)).toBe(false);
      expect(isPositiveInt(1.5)).toBe(false);
      expect(isPositiveInt(NaN)).toBe(false);
      expect(isPositiveInt('1')).toBe(false);
    });

    it('covers number, digits-only string, zero/negative, and fallback branches in parsePositiveInt', () => {
      expect(parsePositiveInt(7)).toBe(7);
      expect(parsePositiveInt(0)).toBeNull();
      expect(parsePositiveInt(-3)).toBeNull();
      expect(parsePositiveInt(2.5)).toBeNull();
      expect(parsePositiveInt('  12  ')).toBe(12);
      expect(parsePositiveInt('0')).toBeNull();
      expect(parsePositiveInt('   ')).toBeNull();
      expect(parsePositiveInt('12a')).toBeNull();
      expect(parsePositiveInt(undefined)).toBeNull();
      expect(parsePositiveInt({})).toBeNull();
    });
  });

  describe('isValidDate branch coverage', () => {
    it('rejects non-strings, non-matching formats, and calendar rollovers', () => {
      expect(isValidDate(20260814)).toBe(false);
      expect(isValidDate('2026-8-14')).toBe(false);
      expect(isValidDate('2025-02-29')).toBe(false);
      expect(isValidDate('2026-04-31')).toBe(false);
      expect(isValidDate('2026-13-01')).toBe(false);
      expect(isValidDate('2024-02-29')).toBe(true);
    });
  });

  describe('isValidTime branch coverage', () => {
    it('covers 0x/1x and 20-23 hour branches and rejects out-of-range times', () => {
      expect(isValidTime('09:05')).toBe(true);
      expect(isValidTime('19:59')).toBe(true);
      expect(isValidTime('20:00')).toBe(true);
      expect(isValidTime('23:59')).toBe(true);
      expect(isValidTime('24:00')).toBe(false);
      expect(isValidTime('14:60')).toBe(false);
      expect(isValidTime('8:00')).toBe(false);
      expect(isValidTime(1230)).toBe(false);
    });
  });

  describe('isValidEmail branch coverage', () => {
    it('covers whitespace, missing/multiple @, and domain slice dot checks', () => {
      expect(isValidEmail(null)).toBe(false);
      expect(isValidEmail('user example@domain.com')).toBe(false);
      expect(isValidEmail('no-at.example.com')).toBe(false);
      expect(isValidEmail('@example.com')).toBe(false);
      expect(isValidEmail('a@b@example.com')).toBe(false);
      // Slice check: value.slice(at + 2, -1).includes('.')
      expect(isValidEmail('a@.com')).toBe(false);
      expect(isValidEmail('a@b.')).toBe(false);
      expect(isValidEmail('a@b.c')).toBe(true);
      expect(isValidEmail('a@b.cd')).toBe(true);
    });
  });

  describe('isValidPhone branch coverage', () => {
    it('covers allowed charset, digit count threshold (>= 6), and non-string/invalid inputs', () => {
      expect(isValidPhone('+39 (02) 1234-56')).toBe(true);
      expect(isValidPhone('123456')).toBe(true);
      expect(isValidPhone('12345')).toBe(false);
      expect(isValidPhone('+39 12-3')).toBe(false);
      expect(isValidPhone('+39-123456!')).toBe(false);
      expect(isValidPhone(393401234567)).toBe(false);
    });
  });

  describe('required error detail generator', () => {
    it('should generate the exact required rule structure and message', () => {
      const detail = required('username');
      expect(detail).toEqual({
        field: 'username',
        rule: 'required',
        message: 'username is required.',
      });
    });
  });

  describe('invalid error detail generator', () => {
    it('should format the message using EXPECTED constants and assign rule as invalid', () => {
      const detail = invalid('age', EXPECTED.positiveInt);
      expect(detail).toEqual({
        field: 'age',
        rule: 'invalid',
        message: 'age must be a positive integer.',
      });
    });
  });

  describe('tooLong error detail generator', () => {
    it('should generate the correct max length constraint rule and message', () => {
      const detail = tooLong('bio', 100);
      expect(detail).toEqual({
        field: 'bio',
        rule: 'too_long',
        message: 'bio must be at most 100 characters.',
      });
    });
  });

  describe('unknown error detail generator', () => {
    it('should generate the unallowed field rule and message', () => {
      const detail = unknown('unrecognizedParam');
      expect(detail).toEqual({
        field: 'unrecognizedParam',
        rule: 'unknown',
        message: 'unrecognizedParam is not allowed.',
      });
    });
  });

  describe('invalidFields wrapper', () => {
    it('should wrap an array of details inside a ValidationError instance with proper metadata', () => {
      const sampleDetails = [
        required('email'),
        invalid('email', EXPECTED.email),
      ];

      const error = invalidFields(sampleDetails);

      expect(error).toBeInstanceOf(ValidationError);
      expect(error.status).toBe(400);
      expect(error.code).toBe('VALIDATION_ERROR');
      expect(error.message).toBe('The request contains invalid fields.');
      expect(error.details).toEqual(sampleDetails);
    });
  });
});