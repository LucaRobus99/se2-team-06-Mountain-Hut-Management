import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPasswordResetService } from '../../../../src/services/passwordResetService.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('passwordResetService - Black-Box Tests', () => {
  let db;
  let userDao;
  let passwordResetDao;
  let emailService;
  let passwordResetService;
  const fixedNow = new Date('2026-08-14T07:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();

    db = {
      transaction: vi.fn(async (callback) => callback('mock-tx')),
    };

    userDao = {
      findByEmail: vi.fn(),
      changePassword: vi.fn(),
    };

    passwordResetDao = {
      deleteExpired: vi.fn(),
      replaceForUser: vi.fn(),
      findValidByHash: vi.fn(),
      markUsed: vi.fn(),
      deleteForUser: vi.fn(),
    };

    emailService = {
      sendPasswordReset: vi.fn().mockResolvedValue({ status: 'sent' }),
    };

    passwordResetService = createPasswordResetService({
      db,
      userDao,
      passwordResetDao,
      emailService,
      appBaseUrl: 'https://hut.test',
      now: () => fixedNow,
    });
  });

  describe('request (Password Recovery Initiation)', () => {
    it('should throw ValidationError if email is missing, malformed, or too long', async () => {
      await expect(passwordResetService.request('')).rejects.toThrow(ValidationError);
      await expect(passwordResetService.request('invalid-email')).rejects.toThrow(ValidationError);
      await expect(passwordResetService.request(null)).rejects.toThrow(ValidationError);

      const tooLongEmail = `${'a'.repeat(250)}@hut.test`;
      await expect(passwordResetService.request(tooLongEmail)).rejects.toThrow(ValidationError);
    });

    it('should silently succeed and skip email/db operations if email does not exist (Anti-Enumeration)', async () => {
      userDao.findByEmail.mockResolvedValue(null);

      const result = await passwordResetService.request('unknown@hut.test');

      expect(result).toEqual({ requested: true, delivery: { status: 'skipped' } });
      expect(db.transaction).not.toHaveBeenCalled();
      expect(emailService.sendPasswordReset).not.toHaveBeenCalled();
    });

    it('should normalize email casing/whitespace, create a token in transaction, and send email', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'mario@hut.test', name: 'Mario' });

      const result = await passwordResetService.request('  MARIO@HUT.TEST  ');

      expect(userDao.findByEmail).toHaveBeenCalledWith('mario@hut.test');
      expect(result).toEqual({ requested: true, delivery: { status: 'sent' } });
      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(passwordResetDao.replaceForUser).toHaveBeenCalled();
      expect(emailService.sendPasswordReset).toHaveBeenCalledWith(
        expect.objectContaining({
          to: 'mario@hut.test',
          name: 'Mario',
          resetUrl: expect.stringContaining('https://hut.test/reset-password?token='),
        })
      );
    });

    it('should report skipped delivery when emailService is missing or skips sending', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'mario@hut.test', name: 'Mario' });

      const noEmailService = createPasswordResetService({
        db,
        userDao,
        passwordResetDao,
        now: () => fixedNow,
      });
      await expect(noEmailService.request('mario@hut.test')).resolves.toEqual({
        requested: true,
        delivery: { status: 'skipped' },
      });

      emailService.sendPasswordReset.mockResolvedValueOnce({ skipped: true });
      await expect(passwordResetService.request('mario@hut.test')).resolves.toEqual({
        requested: true,
        delivery: { status: 'skipped' },
      });
    });

    it('should handle email delivery failure gracefully without revealing account existence', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'mario@hut.test', name: 'Mario' });
      emailService.sendPasswordReset.mockRejectedValueOnce(new Error('SMTP down'));

      const result = await passwordResetService.request('mario@hut.test');

      expect(result).toEqual({ requested: true, delivery: { status: 'failed' } });
    });
  });

  describe('reset (Password Execution)', () => {
    it('should throw ValidationError if token or newPassword length/format is invalid', async () => {
      await expect(passwordResetService.reset('shorttoken', 'Password123!')).rejects.toThrow(
        ValidationError
      );
      await expect(
        passwordResetService.reset('a'.repeat(201), 'Password123!')
      ).rejects.toThrow(ValidationError);
      await expect(
        passwordResetService.reset('validtokenlongenough123456', 'short')
      ).rejects.toThrow(ValidationError);
      await expect(
        passwordResetService.reset('validtokenlongenough123456', 'p'.repeat(129))
      ).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError (INVALID_RESET_TOKEN) if token is invalid or expired', async () => {
      passwordResetDao.findValidByHash.mockResolvedValue(null);

      await expect(
        passwordResetService.reset('validtokenlongenough123456', 'NewSecurePassword123!')
      ).rejects.toMatchObject({ code: 'INVALID_RESET_TOKEN' });
    });

    it('should successfully reset password, mark token as used, and clean up user tokens', async () => {
      passwordResetDao.findValidByHash.mockResolvedValue({ id: 10, user_id: 1 });

      await passwordResetService.reset('validtokenlongenough123456', 'NewSecurePassword123!');

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(passwordResetDao.markUsed).toHaveBeenCalledWith(
        expect.anything(),
        10,
        fixedNow.toISOString()
      );
      expect(userDao.changePassword).toHaveBeenCalledWith(
        expect.anything(),
        1,
        expect.any(String)
      );
      expect(passwordResetDao.deleteForUser).toHaveBeenCalledWith(expect.anything(), 1);
    });
  });
});