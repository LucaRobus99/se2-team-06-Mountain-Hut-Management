import { describe, it, expect } from 'vitest';
import {
  validateRegistration,
  validatedRegistration,
} from '../../../../src/auth/registerValidation.js';

describe('registerValidation - White-Box Tests', () => {
  const validBase = {
    name: 'Mario Rossi',
    email: 'mario@example.com',
    phone: '+393331234567',
    password: 'Password123!',
  };

  describe('Internal validation rules and boundary lengths', () => {
    it('triggers too_long rule if name exceeds 100 characters', () => {
      const errors = validateRegistration({
        ...validBase,
        name: 'a'.repeat(101),
      });
      const nameError = errors.find((e) => e.field === 'name');

      expect(nameError).toBeDefined();
      expect(nameError.rule).toBe('too_long');
    });

    it('triggers too_long rule if email exceeds 255 characters', () => {
      const longEmailLocal = 'a'.repeat(250);
      const errors = validateRegistration({
        ...validBase,
        email: `${longEmailLocal}@ex.com`,
      });
      const emailError = errors.find((e) => e.field === 'email');

      expect(emailError).toBeDefined();
      expect(emailError.rule).toBe('too_long');
    });

    it('triggers too_long rule if notes or emergencyContact exceed their limits', () => {
      const notesErrors = validateRegistration({
        ...validBase,
        notes: 'x'.repeat(1001),
      });
      const notesError = notesErrors.find((e) => e.field === 'notes');
      expect(notesError).toBeDefined();
      expect(notesError.rule).toBe('too_long');

      const emergencyErrors = validateRegistration({
        ...validBase,
        emergencyContact: 'y'.repeat(201),
      });
      const emergencyError = emergencyErrors.find((e) => e.field === 'emergencyContact');
      expect(emergencyError).toBeDefined();
      expect(emergencyError.rule).toBe('too_long');
    });

    it('handles non-string types on required and optional fields', () => {
      const errors = validateRegistration({
        name: 123,
        email: ['mario@example.com'],
        phone: true,
        password: { raw: 'Password123!' },
        notes: 42,
        emergencyContact: false,
      });

      expect(errors.map((e) => e.field)).toEqual(
        expect.arrayContaining(['name', 'email', 'phone', 'password', 'notes', 'emergencyContact'])
      );
    });

    it('accepts exact boundary lengths and trims optional fields in validatedRegistration', () => {
      const exactErrors = validateRegistration({
        name: 'a'.repeat(100),
        email: 'mario@example.com',
        phone: '+393331234567',
        password: 'a'.repeat(128),
        notes: 'n'.repeat(1000),
        emergencyContact: 'e'.repeat(200),
      });
      expect(exactErrors).toHaveLength(0);

      const normalized = validatedRegistration({
        ...validBase,
        notes: '   ',
        emergencyContact: '',
      });
      expect(normalized.notes).toBeNull();
      expect(normalized.emergencyContact).toBeNull();
    });
  });
});
