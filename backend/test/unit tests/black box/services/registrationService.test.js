import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ConflictError, ValidationError } from '../../../../src/errors/AppError.js';
import {
  setupRegistrationService,
  registrationBody,
  uniqueViolation,
  expectEmailConflict,
} from '../../../helpers/registrationTestUtils.js';

describe('registrationService - Black-Box Tests', () => {
  let userDao;
  let registrationService;

  beforeEach(() => {
    vi.clearAllMocks();
    ({ userDao, registrationService } = setupRegistrationService());
  });

  describe('registerHiker', () => {
    it('should successfully register a new hiker when valid data and unique email are provided', async () => {
      const inputBody = registrationBody({ name: 'Mario Rossi', email: 'mario.rossi@example.com', password: 'StrongPassword123!' });
      userDao.findByEmail.mockResolvedValue(null);
      userDao.createHiker.mockResolvedValue({ id: 10, ...inputBody, role: 'hiker' });

      const result = await registrationService.registerHiker(inputBody);

      expect(result).toBeDefined();
      expect(result.id).toBe(10);
      expect(result.email).toBe(inputBody.email);
      expect(userDao.findByEmail).toHaveBeenCalledWith(inputBody.email);
      expect(userDao.createHiker).toHaveBeenCalledOnce();
    });

    it('should throw a ConflictError if the email already exists during the pre-check lookup', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'existing@hut.test' });

      await expect(
        registrationService.registerHiker(registrationBody({ email: 'existing@hut.test' }))
      ).rejects.toThrow(ConflictError);

      expect(userDao.createHiker).not.toHaveBeenCalled();
    });

    it('should throw a ConflictError if a race condition triggers a database unique constraint violation', async () => {
      userDao.findByEmail.mockResolvedValue(null);
      userDao.createHiker.mockRejectedValue(uniqueViolation('users_email_key'));

      await expectEmailConflict(registrationService.registerHiker(registrationBody({ email: 'concurrent@hut.test' })));
    });

    it('should rethrow unexpected database errors that are not unique constraint violations', async () => {
      userDao.findByEmail.mockResolvedValue(null);
      userDao.createHiker.mockRejectedValue(new Error('Database disk full'));

      await expect(
        registrationService.registerHiker(registrationBody({ email: 'error@hut.test' }))
      ).rejects.toThrow('Database disk full');
    });

    it('should throw a ValidationError if input validation fails', async () => {
      const invalidBody = { email: '' }; // Missing required fields

      await expect(
        registrationService.registerHiker(invalidBody)
      ).rejects.toThrow(ValidationError);

      expect(userDao.findByEmail).not.toHaveBeenCalled();
    });
  });
});
