import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createPasswordResetService,
  PASSWORD_RESET_TTL_MS,
} from '../../../../src/services/passwordResetService.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('passwordResetService - White-Box Tests', () => {
  let db;
  let userDao;
  let passwordResetDao;
  let passwordResetService;
  const fixedNow = new Date('2026-08-14T07:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();

    db = { transaction: vi.fn(async (cb) => cb('tx')) };
    userDao = { findByEmail: vi.fn(), changePassword: vi.fn() };
    passwordResetDao = {
      deleteExpired: vi.fn(),
      replaceForUser: vi.fn(),
      findValidByHash: vi.fn(),
      markUsed: vi.fn(),
      deleteForUser: vi.fn(),
    };

    passwordResetService = createPasswordResetService({
      db,
      userDao,
      passwordResetDao,
      appBaseUrl: 'http://localhost:5173/',
      now: () => fixedNow,
    });
  });

  describe('Internal Normalization and Formatting Branches', () => {
    it('should normalize email by trimming and lowercasing in request', async () => {
      userDao.findByEmail.mockResolvedValue(null);

      await passwordResetService.request('  MARIO.ROSSI@EXAMPLE.COM  ');

      expect(userDao.findByEmail).toHaveBeenCalledWith('mario.rossi@example.com');
    });

    it('should skip email delivery safely if emailService is not configured or returns skipped', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'mario@hut.test', name: 'Mario' });

      const serviceNoEmail = createPasswordResetService({
        db,
        userDao,
        passwordResetDao,
        now: () => fixedNow,
      });
      await expect(serviceNoEmail.request('mario@hut.test')).resolves.toEqual({
        requested: true,
        delivery: { status: 'skipped' },
      });

      const serviceSkippedDelivery = createPasswordResetService({
        db,
        userDao,
        passwordResetDao,
        emailService: { sendPasswordReset: vi.fn().mockResolvedValue({ skipped: true }) },
        now: () => fixedNow,
      });
      await expect(serviceSkippedDelivery.request('mario@hut.test')).resolves.toEqual({
        requested: true,
        delivery: { status: 'skipped' },
      });
    });

    it('should clean trailing slashes from appBaseUrl and pass expiresInHours when generating reset link', async () => {
      userDao.findByEmail.mockResolvedValue({ id: 1, email: 'mario@hut.test', name: 'Mario' });

      let capturedArgs = null;
      const customEmailService = {
        sendPasswordReset: vi.fn(async (args) => {
          capturedArgs = args;
          return { id: 'msg-1' };
        }),
      };

      const serviceWithCustomBase = createPasswordResetService({
        db,
        userDao,
        passwordResetDao,
        emailService: customEmailService,
        appBaseUrl: 'http://localhost:5173///',
        now: () => fixedNow,
      });

      const res = await serviceWithCustomBase.request('mario@hut.test');
      expect(res).toEqual({ requested: true, delivery: { status: 'sent' } });
      expect(capturedArgs.resetUrl.startsWith('http://localhost:5173/reset-password?token=')).toBe(
        true
      );
      expect(capturedArgs.expiresInHours).toBe(24);
    });
  });

  describe('Token Generation, Transaction Order & Reset Execution Branches', () => {
    it('should delete expired tokens before replacing with SHA-256 hash and expected expiry', async () => {
      const events = [];
      db.transaction.mockImplementation(async (cb) => {
        events.push('tx:start');
        const out = await cb('tx');
        events.push('tx:end');
        return out;
      });
      passwordResetDao.deleteExpired.mockImplementation(async () => {
        events.push('deleteExpired');
      });
      passwordResetDao.replaceForUser.mockImplementation(async () => {
        events.push('replaceForUser');
      });

      let rawToken = '';
      const emailService = {
        sendPasswordReset: vi.fn(async ({ resetUrl }) => {
          events.push('sendPasswordReset');
          rawToken = decodeURIComponent(new URL(resetUrl).searchParams.get('token'));
          return {};
        }),
      };

      userDao.findByEmail.mockResolvedValue({ id: 7, email: 'anna@hut.test', name: 'Anna' });

      const service = createPasswordResetService({
        db,
        userDao,
        passwordResetDao,
        emailService,
        now: () => fixedNow,
      });

      const result = await service.request('anna@hut.test');

      expect(result).toEqual({ requested: true, delivery: { status: 'sent' } });
      expect(events).toEqual([
        'tx:start',
        'deleteExpired',
        'replaceForUser',
        'tx:end',
        'sendPasswordReset',
      ]);

      const expectedExpiry = new Date(fixedNow.getTime() + PASSWORD_RESET_TTL_MS).toISOString();
      expect(passwordResetDao.deleteExpired).toHaveBeenCalledWith('tx', fixedNow.toISOString());
      expect(passwordResetDao.replaceForUser).toHaveBeenCalledWith(
        'tx',
        7,
        expect.stringMatching(/^[0-9a-f]{64}$/),
        expectedExpiry
      );

      const storedHash = passwordResetDao.replaceForUser.mock.calls[0][2];
      expect(rawToken.length).toBeGreaterThanOrEqual(16);
      expect(storedHash).not.toBe(rawToken);
    });

    it('should report all invalid fields in reset when both token and password fail validation', async () => {
      try {
        await passwordResetService.reset('bad', '123');
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(ValidationError);
        expect(err.details.map((d) => d.field)).toEqual(['token', 'newPassword']);
      }
    });

    it('should trim token and execute reset steps in order with hashed password', async () => {
      const steps = [];
      passwordResetDao.findValidByHash.mockImplementation(async () => {
        steps.push('findValidByHash');
        return { id: 99, user_id: 3 };
      });
      passwordResetDao.markUsed.mockImplementation(async () => {
        steps.push('markUsed');
      });
      userDao.changePassword.mockImplementation(async () => {
        steps.push('changePassword');
      });
      passwordResetDao.deleteForUser.mockImplementation(async () => {
        steps.push('deleteForUser');
      });

      const plainPassword = 'NewPassword123!';
      await passwordResetService.reset('  valid-token-value-123456  ', plainPassword);

      expect(steps).toEqual([
        'findValidByHash',
        'markUsed',
        'changePassword',
        'deleteForUser',
      ]);
      expect(passwordResetDao.findValidByHash).toHaveBeenCalledWith(
        'tx',
        expect.stringMatching(/^[0-9a-f]{64}$/),
        fixedNow.toISOString()
      );
      expect(userDao.changePassword).toHaveBeenCalledWith(
        'tx',
        3,
        expect.any(String)
      );
      const storedPasswordHash = userDao.changePassword.mock.calls[0][2];
      expect(storedPasswordHash).not.toBe(plainPassword);
    });
  });
});