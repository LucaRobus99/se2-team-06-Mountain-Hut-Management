import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createAccountService } from '../../../../src/services/accountService.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

vi.mock('../../../../src/services/password.js', () => ({
  hashPassword: vi.fn((pwd) => `hashed_${pwd}`),
  verifyPassword: vi.fn((hash, pwd) => hash === `hashed_${pwd}`),
}));

const validPngBase64 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const validJpegBase64 =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';

const validWebpBase64 =
  'data:image/webp;base64,UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==';

describe('accountService - Black-Box Tests', () => {
  let userDao;
  let service;

  const mockUser = {
    id: 1,
    name: 'Mario Rossi',
    phone: '+39333123456',
    notes: 'Some notes',
    emergency_contact: 'Luigi +39333654321',
    password_hash: 'hashed_OldPassword123!',
  };

  beforeEach(() => {
    vi.clearAllMocks();

    userDao = {
      findById: vi.fn().mockResolvedValue({ ...mockUser }),
      updateProfile: vi.fn().mockImplementation((id, data) => Promise.resolve({ id, ...data })),
      changePassword: vi.fn().mockResolvedValue(true),
      setAvatar: vi.fn().mockImplementation((id, blob, mime) =>
        Promise.resolve({ id, avatar_blob: blob, avatar_mime: mime })
      ),
      getAvatar: vi.fn().mockResolvedValue({
        avatar_blob: Buffer.from('test'),
        avatar_mime: 'image/png',
      }),
    };

    service = createAccountService({ userDao });
  });

  describe('updateProfile', () => {
    it('updates valid profile fields and preserves untouched fields', async () => {
      const result = await service.updateProfile(1, {
        name: '  New Name  ',
        phone: '+39333999999',
      });

      expect(userDao.findById).toHaveBeenCalledWith(1);
      expect(userDao.updateProfile).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          name: 'New Name',
          phone: '+39333999999',
          notes: 'Some notes',
          emergencyContact: 'Luigi +39333654321',
        })
      );
      expect(result.name).toBe('New Name');
    });

    it('allows clearing or updating optional notes and emergencyContact fields', async () => {
      await service.updateProfile(1, {
        notes: '',
        emergencyContact: null,
      });

      expect(userDao.updateProfile).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          notes: null,
          emergencyContact: null,
        })
      );

      await service.updateProfile(1, {
        notes: '   ',
        emergencyContact: '\t ',
      });

      expect(userDao.updateProfile).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          notes: null,
          emergencyContact: null,
        })
      );

      await service.updateProfile(1, {
        notes: 'Allergic to nuts',
        emergencyContact: 'Anna +39333000111',
      });

      expect(userDao.updateProfile).toHaveBeenCalledWith(
        1,
        expect.objectContaining({
          notes: 'Allergic to nuts',
          emergencyContact: 'Anna +39333000111',
        })
      );
    });

    it('rejects missing, non-object, empty, or unknown profile fields', async () => {
      await expect(service.updateProfile(1, null)).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, [])).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, {})).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, { role: 'admin' })).rejects.toThrow(ValidationError);
    });

    it('rejects blank required fields, invalid phone numbers, or overly long values', async () => {
      await expect(service.updateProfile(1, { name: '   ' })).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, { phone: '' })).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, { phone: 'abc' })).rejects.toThrow(ValidationError);
      await expect(service.updateProfile(1, { name: 'a'.repeat(101) })).rejects.toThrow(
        ValidationError
      );
      await expect(service.updateProfile(1, { notes: 'x'.repeat(1001) })).rejects.toThrow(
        ValidationError
      );
    });
  });

  describe('changePassword', () => {
    it('changes password when current password is valid and new password differs and meets length rules', async () => {
      await service.changePassword(1, {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewSecurePassword123!',
      });

      expect(userDao.changePassword).toHaveBeenCalledWith(1, 'hashed_NewSecurePassword123!');
    });

    it('rejects invalid payload structure or password length outside 8-128 characters', async () => {
      await expect(service.changePassword(1, null)).rejects.toThrow(ValidationError);
      await expect(
        service.changePassword(1, {
          currentPassword: 'OldPassword123!',
          newPassword: 'NewSecurePassword123!',
          extra: true,
        })
      ).rejects.toThrow(ValidationError);
      await expect(
        service.changePassword(1, {
          currentPassword: '',
          newPassword: 'NewSecurePassword123!',
        })
      ).rejects.toThrow(ValidationError);
      await expect(
        service.changePassword(1, {
          currentPassword: 'OldPassword123!',
          newPassword: 'short',
        })
      ).rejects.toThrow(ValidationError);
      await expect(
        service.changePassword(1, {
          currentPassword: 'OldPassword123!',
          newPassword: 'a'.repeat(129),
        })
      ).rejects.toThrow(ValidationError);
    });

    it('rejects when current password is wrong or matches the current password', async () => {
      await expect(
        service.changePassword(1, {
          currentPassword: 'WrongPassword!',
          newPassword: 'NewSecurePassword123!',
        })
      ).rejects.toThrow(ValidationError);

      await expect(
        service.changePassword(1, {
          currentPassword: 'OldPassword123!',
          newPassword: 'OldPassword123!',
        })
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('Avatar Management (uploadAvatar, removeAvatar, getAvatar)', () => {
    it('accepts valid PNG, JPEG, and WebP base64 images', async () => {
      await service.uploadAvatar(1, { imageData: validPngBase64 });
      expect(userDao.setAvatar).toHaveBeenLastCalledWith(1, expect.any(Buffer), 'image/png');

      await service.uploadAvatar(1, { imageData: validJpegBase64 });
      expect(userDao.setAvatar).toHaveBeenLastCalledWith(1, expect.any(Buffer), 'image/jpeg');

      await service.uploadAvatar(1, { imageData: validWebpBase64 });
      expect(userDao.setAvatar).toHaveBeenLastCalledWith(1, expect.any(Buffer), 'image/webp');
    });

    it('removes an avatar by setting blob and mime to null', async () => {
      const res = await service.removeAvatar(1);
      expect(userDao.setAvatar).toHaveBeenCalledWith(1, null, null);
      expect(res.avatar_mime).toBeNull();
    });

    it('retrieves avatar data', async () => {
      const avatar = await service.getAvatar(1);
      expect(userDao.getAvatar).toHaveBeenCalledWith(1);
      expect(avatar).toHaveProperty('avatar_mime', 'image/png');
    });

    it('rejects malformed payloads, unsupported MIME types, or mismatched image bytes', async () => {
      await expect(service.uploadAvatar(1, null)).rejects.toThrow(ValidationError);
      await expect(
        service.uploadAvatar(1, { imageData: validPngBase64, extra: 'field' })
      ).rejects.toThrow(ValidationError);
      await expect(
        service.uploadAvatar(1, {
          imageData: 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==',
        })
      ).rejects.toThrow(ValidationError);
      await expect(
        service.uploadAvatar(1, {
          imageData: `data:image/png;base64,${Buffer.from('not-a-png').toString('base64')}`,
        })
      ).rejects.toThrow(ValidationError);
    });
  });
});
