import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  setupRegistrationService,
  registrationBody,
  uniqueViolation,
  expectEmailConflict,
} from '../../../helpers/registrationTestUtils.js';

describe('registrationService - White-Box Tests', () => {
  let userDao;
  let registrationService;

  beforeEach(() => {
    vi.clearAllMocks();
    ({ userDao, registrationService } = setupRegistrationService());
  });

  describe('Internal error handling and error code mapping', () => {
    it('should throw a ConflictError with exact code EMAIL_ALREADY_REGISTERED on pre-check lookup', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'hiker@hut.test' });

      const err = await expectEmailConflict(registrationService.registerHiker(registrationBody()));
      expect(err.message).toBe('An account with this email already exists.');
    });

    it.each(['users_email_key', 'idx_users_email_ci'])(
      'should catch database unique constraint failure matching %s and map to EMAIL_ALREADY_REGISTERED',
      async (constraint) => {
        userDao.findByEmail.mockResolvedValue(null);
        userDao.createHiker.mockRejectedValue(uniqueViolation(constraint));

        await expectEmailConflict(registrationService.registerHiker(registrationBody()));
      },
    );

    it('should pass password hash and payload correctly to userDao.createHiker', async () => {
      const body = registrationBody({
        name: 'John Doe',
        email: 'john@hut.test',
        password: 'SecretPassword!',
        phone: '123456789',
        notes: 'Vegetarian',
        emergencyContact: 'Jane Doe',
      });
      userDao.findByEmail.mockResolvedValue(null);
      userDao.createHiker.mockResolvedValue({ id: 99, ...body });

      await registrationService.registerHiker(body);

      expect(userDao.createHiker).toHaveBeenCalledOnce();
      const passedArg = userDao.createHiker.mock.calls[0][0];

      // Verify that passwordHash was generated as a valid scrypt string
      expect(passedArg.passwordHash).toBeTypeOf('string');
      expect(passedArg.passwordHash.startsWith('scrypt$')).toBe(true);

      expect(passedArg).toMatchObject({
        name: 'John Doe',
        email: 'john@hut.test',
        phone: '123456789',
        notes: 'Vegetarian',
        emergencyContact: 'Jane Doe',
      });
    });
  });
});
