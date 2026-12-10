import { expect, vi } from 'vitest';
import { createRegistrationService } from '../../src/services/registrationService.js';
import { ConflictError } from '../../src/errors/AppError.js';
import { rejectionOf } from './rejectionOf.js';

/** A registration service wired to a fresh mocked user DAO. */
export function setupRegistrationService() {
  const userDao = { findByEmail: vi.fn(), createHiker: vi.fn() };
  return { userDao, registrationService: createRegistrationService({ userDao }) };
}

/** A valid registration body; override any field per test. */
export function registrationBody(overrides = {}) {
  return {
    name: 'Test Hiker',
    email: 'hiker@hut.test',
    password: 'Password123!',
    phone: '+393331234567',
    ...overrides,
  };
}

/** The error Postgres raises when an insert hits a unique index. */
export function uniqueViolation(constraint) {
  return Object.assign(
    new Error(`duplicate key value violates unique constraint "${constraint}"`),
    { code: '23505', constraint },
  );
}

/** Asserts the promise rejects with the duplicate-email ConflictError. */
export async function expectEmailConflict(promise) {
  const err = await rejectionOf(promise);
  expect(err).toBeInstanceOf(ConflictError);
  expect(err.code).toBe('EMAIL_ALREADY_REGISTERED');
  return err;
}
