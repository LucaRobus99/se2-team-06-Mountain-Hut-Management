import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  createMenu,
  getPublicMenus,
  getPublicSlotMenu,
  listMenus,
  updateMenu,
  deleteMenu,
  listSlotMenus,
  addSlotMenu,
  updateSlotMenu,
  deleteSlotMenu,
} from '../../../../src/api/menus.js';

describe('menus API client - White-Box Tests', () => {
  let fetchMock;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  describe('createMenu', () => {
    it('sends POST /api/menus with credentials and JSON body and returns parsed response', async () => {
      const payload = { mealId: 2, name: 'Hut Lunch', content: 'Polenta' };
      const created = { id: 10, ...payload };
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValueOnce(created),
      });

      const res = await createMenu(payload);

      expect(res).toEqual(created);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(fetchMock).toHaveBeenCalledWith('/api/menus', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    });

    it('returns null when response is ok but body JSON fails to parse', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockRejectedValueOnce(new SyntaxError('Bad JSON')),
      });

      await expect(createMenu({ name: 'Test' })).resolves.toBeNull();
    });

    it('throws connection error when fetch rejects', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));

      await expect(createMenu({ name: 'Test' })).rejects.toThrow(
        'Cannot connect to the hut server. Please try again.'
      );
    });

    it('attaches error details and uses fallback message when response is not ok or JSON is invalid', async () => {
      const details = [{ field: 'name', message: 'Required' }];
      fetchMock.mockResolvedValueOnce({
        ok: false,
        json: vi.fn().mockResolvedValueOnce({
          error: { message: 'Validation failed', details },
        }),
      });

      await expect(createMenu({})).rejects.toMatchObject({
        message: 'Validation failed',
        details,
      });

      fetchMock.mockResolvedValueOnce({
        ok: false,
        json: vi.fn().mockResolvedValueOnce({}),
      });

      await expect(createMenu({})).rejects.toMatchObject({
        message: 'Unable to save the menu.',
        details: [],
      });

      fetchMock.mockResolvedValueOnce({
        ok: false,
        json: vi.fn().mockRejectedValueOnce(new SyntaxError('Unexpected end of JSON')),
      });

      await expect(createMenu({})).rejects.toMatchObject({
        message: 'Unable to save the menu.',
        details: [],
      });
    });
  });

  describe('getPublicMenus', () => {
    it('queries /api/availability/menus with date, meal, and AbortSignal and returns body.slots', async () => {
      const controller = new AbortController();
      const slots = [{ slotId: 1, menu: null }];
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValueOnce({ slots }),
      });

      const res = await getPublicMenus({
        date: '2026-12-01',
        meal: 'lunch',
        signal: controller.signal,
      });

      expect(res).toEqual(slots);
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/availability/menus?date=2026-12-01&meal=lunch',
        { signal: controller.signal, cache: 'no-store' }
      );
    });

    it('throws when response is not ok, body.slots is not an array, or fetch rejects', async () => {
      fetchMock.mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValueOnce({ slots: null }),
      });

      await expect(getPublicMenus({ date: '2026-12-01', meal: 'lunch' })).rejects.toThrow(
        'Unable to load menus. Please try again.'
      );

      fetchMock.mockResolvedValueOnce({
        ok: false,
        json: vi.fn().mockResolvedValueOnce({ error: { message: 'Bad date' } }),
      });

      await expect(getPublicMenus({ date: 'bad', meal: 'lunch' })).rejects.toThrow('Bad date');

      const netErr = new Error('Network error');
      fetchMock.mockRejectedValueOnce(netErr);
      await expect(getPublicMenus({ date: '2026-12-01', meal: 'lunch' })).rejects.toBe(netErr);
    });
  });

  describe('getPublicSlotMenu', () => {
    const slot = { slotId: 7, date: '2099-12-19', meal: 'lunch', startTime: '12:00', endTime: '13:00', menus: [] };
    it('requests the exact slot without caching and keeps empty menus distinct', async () => {
      const controller = new AbortController();
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => slot });
      await expect(getPublicSlotMenu(7, { signal: controller.signal })).resolves.toEqual(slot);
      expect(fetchMock).toHaveBeenCalledWith('/api/availability/7/menus', { signal: controller.signal, cache: 'no-store' });
    });
    it('distinguishes a missing slot from an API error or mismatched response', async () => {
      fetchMock.mockResolvedValueOnce({ status: 404, json: async () => ({}) });
      await expect(getPublicSlotMenu(7)).resolves.toBeNull();
      fetchMock.mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) });
      await expect(getPublicSlotMenu(7)).rejects.toThrow();
      fetchMock.mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ ...slot, slotId: 8 }) });
      await expect(getPublicSlotMenu(7)).rejects.toThrow();
    });
  });

  describe('staffMenuRequest and exported helpers', () => {
    it('omits Content-Type and body when input is undefined, and returns null on 204', async () => {
      fetchMock.mockResolvedValueOnce({ status: 204 });
      await expect(deleteMenu(7)).resolves.toBeNull();
      expect(fetchMock).toHaveBeenCalledWith('/api/menus/7', {
        method: 'DELETE',
        credentials: 'include',
      });

      fetchMock.mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: vi.fn().mockResolvedValueOnce([{ id: 1 }]),
      });
      await expect(listMenus()).resolves.toEqual([{ id: 1 }]);
      expect(fetchMock).toHaveBeenLastCalledWith('/api/menus', {
        method: 'GET',
        credentials: 'include',
      });
    });

    it('sends JSON headers and body when input is provided across menu and slot-menu helpers', async () => {
      const bodyInput = { name: 'Updated' };
      fetchMock.mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: vi.fn().mockResolvedValueOnce({ id: 3, ...bodyInput }),
      });
      await expect(updateMenu(3, bodyInput)).resolves.toEqual({ id: 3, ...bodyInput });
      expect(fetchMock).toHaveBeenLastCalledWith('/api/menus/3', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyInput),
      });

      fetchMock.mockResolvedValueOnce({ status: 200, ok: true, json: vi.fn().mockResolvedValueOnce([]) });
      await listSlotMenus(12);
      expect(fetchMock).toHaveBeenLastCalledWith('/api/slots/12/menus', {
        method: 'GET',
        credentials: 'include',
      });

      fetchMock.mockResolvedValueOnce({ status: 201, ok: true, json: vi.fn().mockResolvedValueOnce({ id: 9 }) });
      await addSlotMenu(12, { menuId: 2 });
      expect(fetchMock).toHaveBeenLastCalledWith('/api/slots/12/menus', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ menuId: 2 }),
      });

      fetchMock.mockResolvedValueOnce({ status: 200, ok: true, json: vi.fn().mockResolvedValueOnce({ id: 9 }) });
      await updateSlotMenu(12, 9, { name: 'Variant' });
      expect(fetchMock).toHaveBeenLastCalledWith('/api/slots/12/menus/9', {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Variant' }),
      });

      fetchMock.mockResolvedValueOnce({ status: 204 });
      await expect(deleteSlotMenu(12, 9)).resolves.toBeNull();
      expect(fetchMock).toHaveBeenLastCalledWith('/api/slots/12/menus/9', {
        method: 'DELETE',
        credentials: 'include',
      });
    });

    it('throws error message from response body or fallback on non-204 failure or fetch rejection', async () => {
      fetchMock.mockResolvedValueOnce({
        status: 403,
        ok: false,
        json: vi.fn().mockResolvedValueOnce({ error: { message: 'Forbidden' } }),
      });
      await expect(listMenus()).rejects.toThrow('Forbidden');

      fetchMock.mockResolvedValueOnce({
        status: 500,
        ok: false,
        json: vi.fn().mockRejectedValueOnce(new Error('Invalid JSON')),
      });
      await expect(listMenus()).rejects.toThrow('Unable to complete the menu request.');

      const fetchErr = new Error('Fetch failed');
      fetchMock.mockRejectedValueOnce(fetchErr);
      await expect(listMenus()).rejects.toBe(fetchErr);
    });
  });
});