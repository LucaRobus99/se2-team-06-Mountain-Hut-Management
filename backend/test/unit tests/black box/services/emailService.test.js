import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createEmailService,
  createEmailServiceFromConfig,
} from '../../../../src/services/emailService.js';

const mockCreateFn = vi.fn();

vi.mock('mailgun.js', () => {
  return {
    default: class MockMailgun {
      client({ url }) {
        return {
          messages: {
            create: (...args) => mockCreateFn(url, ...args),
          },
        };
      }
    },
  };
});

describe('emailService - Black-Box Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateFn.mockResolvedValue({ id: 'msg-default', message: 'Queued. Thank you.' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('isEnabled', () => {
    it('should return false if apiKey or domain are missing', () => {
      const serviceNoKey = createEmailService({ apiKey: null, domain: 'example.com' });
      const serviceNoDomain = createEmailService({ apiKey: 'key-123', domain: null });
      const serviceEmpty = createEmailService({});

      expect(serviceNoKey.isEnabled()).toBe(false);
      expect(serviceNoDomain.isEnabled()).toBe(false);
      expect(serviceEmpty.isEnabled()).toBe(false);
    });

    it('should return true if both apiKey and domain are provided', () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });
      expect(service.isEnabled()).toBe(true);
    });
  });

  describe('sendBookingConfirmation', () => {
    it('should skip sending and return { skipped: true } if service is disabled (missing client or domain)', async () => {
      const service = createEmailService({ apiKey: null, domain: null });
      const result = await service.sendBookingConfirmation('test@example.com', { name: 'Mario' });

      expect(result).toEqual({ skipped: true });
      expect(mockCreateFn).not.toHaveBeenCalled();
    });

    it('should skip sending if recipient email (to) cannot be resolved', async () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });

      const result = await service.sendBookingConfirmation({ name: 'Mario' });

      expect(result).toEqual({ skipped: true });
      expect(mockCreateFn).not.toHaveBeenCalled();
    });

    it('should successfully send confirmation with expected Mailgun message payload', async () => {
      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        from: 'Custom <from@hut.com>',
      });

      const result = await service.sendBookingConfirmation('mario@example.com', {
        name: 'Mario Rossi',
        date: '2026-08-14',
        start_time: '14:00',
        end_time: '16:00',
        meal: 'lunch',
        guests: 2,
        split: false,
        booking_id: 100,
      });

      expect(result).toEqual({ id: 'msg-default', message: 'Queued. Thank you.' });
      expect(mockCreateFn).toHaveBeenCalledTimes(1);
      const [, domain, msgData] = mockCreateFn.mock.calls[0];
      expect(domain).toBe('example.com');
      expect(msgData).toMatchObject({
        from: 'Custom <from@hut.com>',
        to: ['mario@example.com'],
        subject: 'Booking confirmation',
        template: 'booking-confirmation',
        't:text': 'yes',
      });
      const vars = JSON.parse(msgData['h:X-Mailgun-Variables']);
      expect(vars).toMatchObject({
        name: 'Mario Rossi',
        booking_id: 100,
        guests: 2,
      });
    });

    it('should successfully parse recipient and fields when passed as a single object', async () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });

      const payload = {
        email: 'guest@example.com',
        name: 'Luigi Verdi',
        date: '2026-08-15',
        start_time: '12:00',
        end_time: '13:00',
        meal: 'lunch',
        guests: 4,
        split: true,
        booking_id: 102,
      };

      const result = await service.sendBookingConfirmation(payload);
      expect(result).toEqual({ id: 'msg-default', message: 'Queued. Thank you.' });
      expect(mockCreateFn.mock.calls[0][2].to).toEqual(['guest@example.com']);
    });

    it('should retry transient errors and succeed, while failing immediately on permanent 4xx errors', async () => {
      const transientErr = Object.assign(new Error('Service Unavailable'), { status: 503 });
      mockCreateFn
        .mockRejectedValueOnce(transientErr)
        .mockResolvedValueOnce({ id: 'msg-retry-ok' });

      const retryService = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        retryDelaysMs: [0, 0],
      });

      const okRes = await retryService.sendBookingConfirmation('test@example.com', { name: 'Test' });
      expect(okRes).toEqual({ id: 'msg-retry-ok' });
      expect(mockCreateFn).toHaveBeenCalledTimes(2);

      mockCreateFn.mockReset();
      const permError = Object.assign(new Error('Bad Request'), { status: 400 });
      mockCreateFn.mockRejectedValueOnce(permError);

      const permService = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        retryDelaysMs: [0],
      });

      await expect(
        permService.sendBookingConfirmation('test@example.com', { name: 'Test' })
      ).rejects.toThrow('Bad Request');
      expect(mockCreateFn).toHaveBeenCalledTimes(1);
    });

    it('should fall back to the alternate region when primary region returns 401 or 404', async () => {
      const regionErr = Object.assign(new Error('Unauthorized'), { status: 401 });
      mockCreateFn
        .mockRejectedValueOnce(regionErr)
        .mockResolvedValueOnce({ id: 'msg-eu-ok' });

      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        url: 'https://api.mailgun.net',
        retryDelaysMs: [0],
      });

      const res = await service.sendBookingConfirmation('test@example.com', { name: 'Test' });
      expect(res).toEqual({ id: 'msg-eu-ok' });
      expect(mockCreateFn).toHaveBeenCalledTimes(2);
      expect(mockCreateFn.mock.calls[0][0]).toBe('https://api.mailgun.net');
      expect(mockCreateFn.mock.calls[1][0]).toBe('https://api.eu.mailgun.net');
    });

    it('should fall back from EU to US region and propagate error when both regions fail with 401/404', async () => {
      const regionErr = Object.assign(new Error('Not Found'), { status: 404 });
      mockCreateFn
        .mockRejectedValueOnce(regionErr)
        .mockResolvedValueOnce({ id: 'msg-us-ok' });

      const euService = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        url: 'https://api.eu.mailgun.net/',
        retryDelaysMs: [0],
      });

      const res = await euService.sendBookingConfirmation('test@example.com', { name: 'Test' });
      expect(res).toEqual({ id: 'msg-us-ok' });
      expect(mockCreateFn.mock.calls[0][0]).toBe('https://api.eu.mailgun.net');
      expect(mockCreateFn.mock.calls[1][0]).toBe('https://api.mailgun.net');

      mockCreateFn.mockReset();
      const authErr = Object.assign(new Error('Unauthorized'), { status: 401 });
      mockCreateFn.mockRejectedValue(authErr);

      const failingBothService = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        url: 'https://api.mailgun.net',
        retryDelaysMs: [0],
      });

      await expect(
        failingBothService.sendBookingConfirmation('test@example.com', { name: 'Test' })
      ).rejects.toThrow('Unauthorized');
      expect(mockCreateFn).toHaveBeenCalledTimes(2);
    });
  });

  describe('sendBookingEmail (All Kinds, Requirements & Errors)', () => {
    it('should successfully send updated (modification) and cancelled booking emails', async () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });

      await service.sendBookingEmail('updated', 'mario@example.com', {
        name: 'Mario',
        booking_id: 100,
      });
      expect(mockCreateFn.mock.calls[0][2]).toMatchObject({
        subject: 'Booking modification confirmed',
        template: 'booking-modification',
      });

      await service.sendBookingEmail('cancelled', 'mario@example.com', {
        name: 'Mario',
        booking_id: 100,
      });
      expect(mockCreateFn.mock.calls[1][2]).toMatchObject({
        subject: 'Booking cancelled',
        template: 'booking-cancelled',
      });
    });

    it('should trim large party_requirements and mark party_requirements_truncated', async () => {
      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        maxVariablesBytes: 250,
      });

      const largeRequirements = Array.from({ length: 15 }, (_, idx) => ({
        description: `Requirement note ${idx} - ${'x'.repeat(40)}`,
        allergies: idx % 2 === 0,
      }));

      const res = await service.sendBookingEmail('created', 'mario@example.com', {
        name: 'Mario',
        booking_id: 105,
        party_requirements: largeRequirements,
      });

      expect(res).toBeDefined();
      expect(mockCreateFn).toHaveBeenCalledTimes(1);
      const vars = JSON.parse(mockCreateFn.mock.calls[0][2]['h:X-Mailgun-Variables']);
      expect(vars.party_requirements_truncated).toBe(true);
      expect(vars.party_requirements.length).toBeLessThan(largeRequirements.length);
    });

    it('should set party_requirements to null when payload still exceeds maxVariablesBytes after popping all items', async () => {
      const strictService = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        maxVariablesBytes: 30,
      });

      await strictService.sendBookingEmail('created', 'mario@example.com', {
        name: 'Mario Rossi',
        booking_id: 106,
        party_requirements: [{ description: 'Allergy note', allergies: true }],
      });

      const vars = JSON.parse(mockCreateFn.mock.calls[0][2]['h:X-Mailgun-Variables']);
      expect(vars.party_requirements_truncated).toBe(true);
      expect(vars.party_requirements).toBeNull();
    });

    it('should handle non-object fields gracefully', async () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });

      await service.sendBookingEmail('created', 'mario@example.com', null);
      const vars = JSON.parse(mockCreateFn.mock.calls[0][2]['h:X-Mailgun-Variables']);
      expect(vars.name).toBeNull();
      expect(vars.booking_id).toBeNull();
    });

    it('should throw an Error when an unknown booking email kind is requested', async () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });

      await expect(
        service.sendBookingEmail('unknown_kind', 'test@example.com', {})
      ).rejects.toThrow('Unknown booking email: unknown_kind');
    });
  });

  describe('sendPasswordReset', () => {
    it('should skip sending and return { skipped: true } if recipient (to) is missing', async () => {
      const service = createEmailService({ apiKey: 'key-123', domain: 'example.com' });
      const result = await service.sendPasswordReset({
        to: null,
        name: 'Mario',
        resetUrl: 'http://link',
      });

      expect(result).toEqual({ skipped: true });
      await expect(service.sendPasswordReset()).resolves.toEqual({ skipped: true });
    });

    it('should successfully send password reset email and propagate errors on failure', async () => {
      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        retryDelaysMs: [0],
      });

      const result = await service.sendPasswordReset({
        to: 'mario@example.com',
        name: 'Mario Rossi',
        resetUrl: 'https://hut.test/reset?token=abc',
        expiresInHours: 24,
      });
      expect(result).toBeDefined();

      mockCreateFn.mockRejectedValueOnce(new Error('Mailgun error'));
      await expect(
        service.sendPasswordReset({ to: 'mario@example.com', resetUrl: 'https://hut.test/reset' })
      ).rejects.toThrow('Mailgun error');
    });
  });

  describe('verifyTemplates & Config Factory', () => {
    it('should return disabled status when service is not configured', async () => {
      const service = createEmailService({});
      await expect(service.verifyTemplates()).resolves.toEqual({
        enabled: false,
        templates: [],
      });
    });

    it('should report template verification results when enabled', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn().mockResolvedValue({
          ok: true,
          status: 200,
          json: async () => ({
            template: { versions: [{ tag: 'v1', active: true }] },
          }),
        })
      );

      const service = createEmailServiceFromConfig({
        mailgunApiKey: 'key-123',
        mailgunDomain: 'hut.test',
        mailgunFrom: 'Hut <noreply@hut.test>',
        mailgunTemplate: 'booking-confirmation',
        mailgunUpdatedTemplate: 'booking-modification',
        mailgunCancelledTemplate: 'booking-cancelled',
        mailgunResetTemplate: 'password-reset',
        mailgunUrl: 'https://api.mailgun.net',
      });

      const status = await service.verifyTemplates();
      expect(status.enabled).toBe(true);
      expect(status.templates).toHaveLength(4);
      expect(status.templates.every((t) => t.ok && t.active === 'v1')).toBe(true);
    });

    it('should mark template as not ok when no active version exists, JSON is invalid, or region returns 404', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce({
            ok: true,
            status: 200,
            json: async () => ({ template: { versions: [{ tag: 'v1', active: false }] } }),
          })
          .mockResolvedValueOnce({
            ok: false,
            status: 500,
            json: async () => {
              throw new Error('invalid json');
            },
          })
          .mockResolvedValue({
            ok: false,
            status: 404,
            json: async () => ({}),
          })
      );

      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'hut.test',
        template: 't1',
        updatedTemplate: 't2',
        cancelledTemplate: 't3',
        resetTemplate: 't3',
      });

      const status = await service.verifyTemplates();
      expect(status.templates[0]).toMatchObject({ name: 't1', ok: false, active: null, status: 200 });
      expect(status.templates[1]).toMatchObject({ name: 't2', ok: false, active: null, status: 500 });
      expect(status.templates[2]).toMatchObject({ name: 't3', ok: false, active: null, status: 404 });
    });

    it('should record error details when fetch throws during verifyTemplates', async () => {
      vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network down')));

      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'hut.test',
        template: 't1',
        updatedTemplate: 't1',
        cancelledTemplate: 't1',
        resetTemplate: 't1',
      });

      const status = await service.verifyTemplates();
      expect(status.enabled).toBe(true);
      expect(status.templates[0]).toMatchObject({
        name: 't1',
        ok: false,
        active: null,
        status: null,
        error: 'Network down',
      });
    });
  });

  describe('Client Custom URL Configuration', () => {
    it('should initialize successfully when a custom url option is provided', () => {
      const service = createEmailService({
        apiKey: 'key-123',
        domain: 'example.com',
        url: 'https://api.eu.mailgun.net',
      });

      expect(service.isEnabled()).toBe(true);
    });
  });
});