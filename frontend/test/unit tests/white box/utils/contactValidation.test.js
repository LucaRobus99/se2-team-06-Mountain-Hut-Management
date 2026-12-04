import { describe, it, expect } from 'vitest';
import { isValidEmail, isValidPhone } from '../../../../src/utils/contactValidation.js';

describe('contactValidation - White-Box Tests', () => {
  describe('isValidEmail', () => {
    it('rejects non-string inputs and strings containing whitespace', () => {
      expect(isValidEmail(undefined)).toBe(false);
      expect(isValidEmail(null)).toBe(false);
      expect(isValidEmail(12345)).toBe(false);
      expect(isValidEmail('user example@hut.org')).toBe(false);
      expect(isValidEmail('user@hut.org\n')).toBe(false);
    });

    it('rejects addresses with missing, leading, or multiple "@" characters', () => {
      expect(isValidEmail('plain-text')).toBe(false);
      expect(isValidEmail('@hut.org')).toBe(false);
      expect(isValidEmail('a@b@hut.org')).toBe(false);
    });

    it('evaluates the domain slice check value.slice(at + 2, -1).includes(".")', () => {
      // '.' immediately after '@' is skipped by slice(at + 2, -1)
      expect(isValidEmail('a@.org')).toBe(false);
      // Trailing '.' is excluded by -1 slice boundary
      expect(isValidEmail('a@hut.')).toBe(false);
      // No dot inside domain
      expect(isValidEmail('a@hutorg')).toBe(false);
      // Dot inside domain with valid local and TLD parts
      expect(isValidEmail('a@b.c')).toBe(true);
      expect(isValidEmail('hiker.one@dolomites.hut.it')).toBe(true);
    });
  });

  describe('isValidPhone', () => {
    it('rejects non-string values and strings with disallowed characters', () => {
      expect(isValidPhone(null)).toBe(false);
      expect(isValidPhone(393401234567)).toBe(false);
      expect(isValidPhone('+39 340-123-456#')).toBe(false);
      expect(isValidPhone('+39 340 abc 456')).toBe(false);
    });

    it('enforces the minimum 6-digit threshold across allowed formatting characters', () => {
      expect(isValidPhone('12345')).toBe(false);
      expect(isValidPhone('+39 12-3')).toBe(false);
      expect(isValidPhone('123456')).toBe(true);
      expect(isValidPhone('+39 (02) 1234-567.8')).toBe(true);
    });
  });
});