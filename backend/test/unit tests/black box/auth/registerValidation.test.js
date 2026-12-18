import { describe, it, expect } from 'vitest';
import {
  validateRegistration,
  validatedRegistration,
} from '../../../../src/auth/registerValidation.js';

describe('registerValidation - Black-Box Tests', () => {
  const baseValidBody = {
    name: 'Mario Rossi',
    email: 'mario.rossi@example.com',
    phone: '+39 333 1234567',
    password: 'StrongPassword123!',
  };

  describe('validateRegistration', () => {
    it('returns a single body error when payload is missing, null, primitive, or an array', () => {
      const results = [
        validateRegistration(null),
        validateRegistration(undefined),
        validateRegistration('not-an-object'),
        validateRegistration(42),
        validateRegistration([1, 2, 3]),
      ];

      for (const res of results) {
        expect(res).toHaveLength(1);
        expect(res[0].field).toBe('body');
      }
    });

    it('accepts valid registration data with or without optional fields', () => {
      expect(validateRegistration(baseValidBody)).toHaveLength(0);

      expect(
        validateRegistration({
          ...baseValidBody,
          notes: 'Vegetarian meals preferred',
          emergencyContact: 'Jane Doe (+393339999999)',
        })
      ).toHaveLength(0);
    });

    it('rejects missing or whitespace-only required fields', () => {
      const missingErrors = validateRegistration({ notes: 'Just notes' });
      const missingFields = missingErrors.map((e) => e.field);
      expect(missingFields).toContain('name');
      expect(missingFields).toContain('email');
      expect(missingFields).toContain('phone');
      expect(missingFields).toContain('password');

      const whitespaceErrors = validateRegistration({
        name: '   ',
        email: '  ',
        phone: '\t ',
        password: 'Password123!',
      });
      expect(whitespaceErrors.map((e) => e.field)).toEqual(
        expect.arrayContaining(['name', 'email', 'phone'])
      );
    });

    it('rejects unknown fields such as role or unexpected keys', () => {
      const errors = validateRegistration({
        ...baseValidBody,
        role: 'admin',
        unauthorizedKey: true,
      });
      const unknownErrors = errors.filter((e) => e.rule === 'unknown');

      expect(unknownErrors).toHaveLength(2);
      expect(unknownErrors.map((e) => e.field)).toEqual(
        expect.arrayContaining(['role', 'unauthorizedKey'])
      );
    });

    it('validates email format, phone format, and password length boundaries', () => {
      expect(
        validateRegistration({ ...baseValidBody, email: 'invalid-email-format' }).some(
          (e) => e.field === 'email'
        )
      ).toBe(true);

      expect(
        validateRegistration({ ...baseValidBody, phone: '123' }).some(
          (e) => e.field === 'phone'
        )
      ).toBe(true);

      expect(
        validateRegistration({ ...baseValidBody, password: 'short' }).some(
          (e) => e.field === 'password'
        )
      ).toBe(true);

      expect(
        validateRegistration({ ...baseValidBody, password: 'a'.repeat(129) }).some(
          (e) => e.field === 'password'
        )
      ).toBe(true);
    });

    it('enforces maximum lengths on required and optional fields', () => {
      expect(
        validateRegistration({ ...baseValidBody, name: 'x'.repeat(101) }).some(
          (e) => e.field === 'name'
        )
      ).toBe(true);

      expect(
        validateRegistration({ ...baseValidBody, notes: 'n'.repeat(1001) }).some(
          (e) => e.field === 'notes'
        )
      ).toBe(true);

      expect(
        validateRegistration({ ...baseValidBody, emergencyContact: 'c'.repeat(201) }).some(
          (e) => e.field === 'emergencyContact'
        )
      ).toBe(true);
    });
  });

  describe('validatedRegistration (Sanitization and Wrapper)', () => {
    it('trims strings, lowercases email, and normalizes absent optional fields to null', () => {
      const sanitized = validatedRegistration({
        name: '  Mario Rossi  ',
        email: '  MARIO.ROSSI@EXAMPLE.COM ',
        phone: ' +393331234567 ',
        password: 'Password123!',
      });

      expect(sanitized).toEqual({
        name: 'Mario Rossi',
        email: 'mario.rossi@example.com',
        phone: '+393331234567',
        password: 'Password123!',
        notes: null,
        emergencyContact: null,
      });
    });

    it('preserves trimmed optional values when provided', () => {
      const sanitized = validatedRegistration({
        name: '  Mario Rossi  ',
        email: '  MARIO.ROSSI@EXAMPLE.COM ',
        phone: ' +393331234567 ',
        password: 'Password123!',
        notes: '  Some notes  ',
        emergencyContact: ' Jane Doe ',
      });

      expect(sanitized.notes).toBe('Some notes');
      expect(sanitized.emergencyContact).toBe('Jane Doe');
    });

    it('throws when given invalid registration data', () => {
      expect(() => validatedRegistration({ name: '' })).toThrow();
      expect(() => validatedRegistration(null)).toThrow();
    });
  });
});
