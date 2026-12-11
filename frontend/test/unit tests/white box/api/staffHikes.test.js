import { afterEach, describe, expect, it, vi } from 'vitest';
import { listStaffActiveHikes } from '../../../../src/api/hikes.js';

const hike = { id: 1, hikerName: 'Anna Rossi', destination: 'Lago Chiaretto', routeDescription: 'Alpine trail', departureDate: '2026-12-10', departureTime: '08:00:00', returnDate: '2026-12-10', returnTime: '12:30:00', status: 'overdue', passages: [{ name: 'Colle del Viso' }] };
const response = body => ({ ok: true, json: async () => body });
afterEach(() => vi.unstubAllGlobals());

describe('MH-21 staff API client', () => {
  it('requests the staff endpoint using the session and normalizes display times', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ hikes: [hike] })));
    expect(await listStaffActiveHikes(controller.signal)).toEqual([{ ...hike, departureTime: '08:00', returnTime: '12:30' }]);
    expect(fetch).toHaveBeenCalledWith('/api/staff/hikes', { credentials: 'include', signal: controller.signal });
  });
  it('accepts empty lists and rejects invalid or non-active records', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response([])).mockResolvedValueOnce(response([{ ...hike, status: 'completed' }])).mockResolvedValueOnce(response([{ ...hike, returnDate: '2026-02-31' }])));
    expect(await listStaffActiveHikes()).toEqual([]);
    await expect(listStaffActiveHikes()).rejects.toThrow('active hikes list');
    await expect(listStaffActiveHikes()).rejects.toThrow('active hikes list');
  });
  it('preserves authorization errors and does not fall back to personal hikes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 403, json: async () => ({ error: { message: 'Forbidden' } }) }));
    await expect(listStaffActiveHikes()).rejects.toMatchObject({ status: 403 });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
