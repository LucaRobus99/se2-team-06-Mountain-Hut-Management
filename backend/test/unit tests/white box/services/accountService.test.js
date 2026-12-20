import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createAccountService } from '../../../../src/services/accountService.js';
import { ValidationError } from '../../../../src/errors/AppError.js';
import { hashPassword, verifyPassword } from '../../../../src/services/password.js';

vi.mock('../../../../src/services/password.js', () => ({
  hashPassword: vi.fn((pwd) => `hashed:${pwd}`),
  verifyPassword: vi.fn((hash, pwd) => hash === `hashed:${pwd}`),
}));

const PNG_1X1_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

// Minimal valid JPEG SOI + EOI header bytes
const JPEG_HEADER_B64 = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9]).toString(
  'base64'
);

// Minimal valid WEBP RIFF header bytes (12+ bytes)
const WEBP_HEADER_B64 = Buffer.from([
  0x52, 0x49, 0x46, 0x46, // "RIFF"
  0x10, 0x00, 0x00, 0x00, // chunk size
  0x57, 0x45, 0x42, 0x50, // "WEBP"
  0x56, 0x50, 0x38, 0x20,
]).toString('base64');

describe('accountService - White-Box Tests (Branches & Edge Cases)', () => {
  let userDao;
  let service;

  beforeEach(() => {
    vi.clearAllMocks();
    userDao = {
      findById: vi.fn().mockResolvedValue({
        id: 1,
        name: 'Mario Rossi',
        phone: '+39333123456',
        notes: undefined,
        emergency_contact: undefined,
        password_hash: 'hashed:CurrentPass123!',
      }),
      updateProfile: vi.fn().mockImplementation((id, next) => Promise.resolve({ id, ...next })),
      changePassword: vi.fn().mockResolvedValue(undefined),
      setAvatar: vi.fn().mockImplementation((id, data, mime) => Promise.resolve({ id, data, mime })),
      getAvatar: vi.fn().mockResolvedValue(null),
    };
    service = createAccountService({ userDao });
  });

  describe('validateProfile internal branches', () => {
    it('normalizes missing previous optional fields to null and trims valid strings', async () => {
      const updated = await service.updateProfile(1, {
        name: '  Luca Bianchi  ',
        notes: '  Trail note  ',
        emergencyContact: '  +39333111222  ',
      });

      expect(updated).toEqual({
        id: 1,
        name: 'Luca Bianchi',
        phone: '+39333123456',
        notes: 'Trail note',
        emergencyContact: '+39333111222',
      });
    });

    it('rejects non-string values on required and optional fields and enforces field length limits', async () => {
      await expect(service.updateProfile(1, { name: 123 })).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, { notes: { text: 'bad' } })).rejects.toThrow(
        ValidationError
      );
      await expect(service.updateProfile(1, { phone: 'x'.repeat(31) })).rejects.toThrow(
        ValidationError
      );
      await expect(
        service.updateProfile(1, { emergencyContact: 'y'.repeat(201) })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('validateAvatar internal branches (size, base64 canonicality, magic bytes)', () => {
    it('accepts valid PNG, JPEG, and WEBP magic bytes matching declared mime type', async () => {
      await expect(
        service.uploadAvatar(1, { imageData: `data:image/png;base64,${PNG_1X1_B64}` })
      ).resolves.toMatchObject({ mime: 'image/png' });

      await expect(
        service.uploadAvatar(1, { imageData: `data:image/jpeg;base64,${JPEG_HEADER_B64}` })
      ).resolves.toMatchObject({ mime: 'image/jpeg' });

      await expect(
        service.uploadAvatar(1, { imageData: `data:image/webp;base64,${WEBP_HEADER_B64}` })
      ).resolves.toMatchObject({ mime: 'image/webp' });
    });

    it('rejects base64 strings exceeding max length or non-canonical base64 padding', async () => {
      const oversizedBase64 = 'A'.repeat(600 * 1024);
      await expect(
        service.uploadAvatar(1, { imageData: `data:image/png;base64,${oversizedBase64}` })
      ).rejects.toThrow(ValidationError);

      // Non-canonical trailing characters that re-encode differently
      await expect(
        service.uploadAvatar(1, { imageData: 'data:image/png;base64,iVBORw0KGgo==' })
      ).rejects.toThrow(ValidationError);
    });

    it('rejects when declared mime type mismatches actual magic bytes', async () => {
      await expect(
        service.uploadAvatar(1, { imageData: `data:image/jpeg;base64,${PNG_1X1_B64}` })
      ).rejects.toThrow(ValidationError);

      await expect(
        service.uploadAvatar(1, { imageData: `data:image/png;base64,${JPEG_HEADER_B64}` })
      ).rejects.toThrow(ValidationError);

      await expect(
        service.uploadAvatar(1, { imageData: `data:image/webp;base64,${PNG_1X1_B64}` })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('changePassword internal branches', () => {
    it('verifies current password, rejects wrong/unchanged password, and hashes new password', async () => {
      await expect(
        service.changePassword(1, {
          currentPassword: 'WrongPassword!',
          newPassword: 'NewPassword123!',
        })
      ).rejects.toMatchObject({ code: 'INVALID_CURRENT_PASSWORD' });
      expect(verifyPassword).toHaveBeenCalledWith('hashed:CurrentPass123!', 'WrongPassword!');

      await expect(
        service.changePassword(1, {
          currentPassword: 'CurrentPass123!',
          newPassword: 'CurrentPass123!',
        })
      ).rejects.toMatchObject({ code: 'PASSWORD_UNCHANGED' });

      await service.changePassword(1, {
        currentPassword: 'CurrentPass123!',
        newPassword: 'NewPassword123!',
      });

      expect(hashPassword).toHaveBeenCalledWith('NewPassword123!');
      expect(userDao.changePassword).toHaveBeenCalledWith(1, 'hashed:NewPassword123!');
    });
  });
});
