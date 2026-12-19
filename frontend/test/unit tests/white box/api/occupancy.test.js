import { afterEach, describe, it, expect, vi } from 'vitest';
import { listStaffOverview } from '../../../../src/api/occupancy.js';

const schedule = {
  slots: [
    { id: 1, tables: [{ seats: 4, freeSeats: 2 }, { seats: 6, freeSeats: 5 }] },
    { id: 2, tables: [{ seats: 4, freeSeats: 0 }] },
  ],
};
const response = (body, status = 200) => ({
  ok: status < 400,
  status,
  json: async () => body,
});

afterEach(() => vi.unstubAllGlobals());

describe('staff occupancy API', () => {
  it('joins the dedicated occupancy endpoint by slot ID and keeps table metadata', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(schedule))
        .mockResolvedValueOnce(
          response({
            slots: [
              { id: '2', configuredSeats: 4, bookedSeats: 4, remainingSeats: 0 },
              { id: '1', configuredSeats: 10, bookedSeats: 6, remainingSeats: 4 },
            ],
          })
        )
    );
    const data = await listStaffOverview('2026-12-14');
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      '/api/staff/occupancy?date=2026-12-14',
      expect.objectContaining({ credentials: 'include', cache: 'no-store' })
    );
    expect(data.slots[0]).toMatchObject({
      id: 1,
      configuredSeats: 10,
      bookedSeats: 6,
      remainingSeats: 4,
      tables: schedule.slots[0].tables,
    });
    expect(data.slots[1]).toMatchObject({ bookedSeats: 4, remainingSeats: 0 });
    expect(data.warning).toBe('');
  });

  it('uses the real confirmed allocation counts from freeSeats if the endpoint is not deployed', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(schedule))
        .mockResolvedValueOnce(response({}, 404))
    );
    const { slots, warning } = await listStaffOverview('2026-12-14');
    expect(slots[0]).toMatchObject({ configuredSeats: 10, bookedSeats: 3, remainingSeats: 7 });
    expect(slots[1]).toMatchObject({ configuredSeats: 4, bookedSeats: 4, remainingSeats: 0 });
    expect(warning).toBe('');
  });

  it('does not present missing or invalid freeSeats as zero bookings', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          response({
            slots: [
              { id: 1, tables: [{ seats: 6 }] },
              { id: 2, tables: [{ seats: 4, freeSeats: 5 }] },
            ],
          })
        )
        .mockResolvedValueOnce(response({}, 404))
    );
    const data = await listStaffOverview('2026-12-14');
    expect(data.slots[0]).toMatchObject({ configuredSeats: 6, bookedSeats: null, remainingSeats: null });
    expect(data.slots[1]).toMatchObject({ configuredSeats: 4, bookedSeats: null, remainingSeats: null });
    expect(data.warning).toMatch(/unavailable/);
  });

  it('rejects inconsistent occupancy records and uses real schedule data with a warning', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(schedule))
        .mockResolvedValueOnce(
          response({
            slots: [
              { id: 1, configuredSeats: 10, bookedSeats: 12, remainingSeats: 0 },
              { id: 2, configuredSeats: 4, bookedSeats: 4, remainingSeats: 0 },
            ],
          })
        )
    );
    const data = await listStaffOverview('2026-12-14');
    expect(data.slots[0]).toMatchObject({ bookedSeats: 3, remainingSeats: 7 });
    expect(data.warning).toMatch(/staff schedule/);
  });

  it('handles duplicate occupancy records and mismatched slot IDs or capacities with a warning', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(schedule))
        .mockResolvedValueOnce(
          response({
            slots: [
              { id: 1, configuredSeats: 10, bookedSeats: 6, remainingSeats: 4 },
              { id: 1, configuredSeats: 10, bookedSeats: 6, remainingSeats: 4 },
            ],
          })
        )
    );
    const duplicateRes = await listStaffOverview('2026-12-14');
    expect(duplicateRes.warning).toMatch(/staff schedule/);

    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(response(schedule))
        .mockResolvedValueOnce(
          response({
            slots: [
              { id: 1, configuredSeats: 8, bookedSeats: 4, remainingSeats: 4 },
              { id: 2, configuredSeats: 4, bookedSeats: 4, remainingSeats: 0 },
            ],
          })
        )
    );
    const mismatchRes = await listStaffOverview('2026-12-14');
    expect(mismatchRes.warning).toMatch(/staff schedule/);
  });

  it('returns an empty day without a redundant occupancy request', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ slots: [] })));
    expect(await listStaffOverview('2026-12-14')).toEqual({ slots: [], warning: '' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects a malformed schedule or invalid configured slot capacity', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response({})));
    await expect(listStaffOverview('2026-12-14')).rejects.toThrow('Unable to load the daily schedule.');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(response({ slots: [{ id: null, tables: [{ seats: 4 }] }] }))
    );
    await expect(listStaffOverview('2026-12-14')).rejects.toThrow('Invalid configured slot capacity.');

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(response({ slots: [{ id: 1, tables: [{ seats: -1 }] }] }))
    );
    await expect(listStaffOverview('2026-12-14')).rejects.toThrow('Invalid configured slot capacity.');
  });
});
