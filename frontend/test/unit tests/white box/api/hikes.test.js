import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  registerHike,
  listHikes,
  getHike,
  completeHike,
  listHikeCatalogue,
} from '../../../../src/api/hikes.js';

function makeResponse({ ok = true, status = 200, jsonData, rejectJson = false }) {
  return {
    ok,
    status,
    json: rejectJson
      ? vi.fn().mockRejectedValue(new Error('invalid json'))
      : vi.fn().mockResolvedValue(jsonData),
  };
}

describe('hikes API client - White-Box Tests', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends POST /api/hikes with JSON body and credentials included', async () => {
    const created = { id: 12, destination: 'Seceda' };
    vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: created }));

    const payload = { destination: 'Seceda', partySize: 2 };
    const result = await registerHike(payload);

    expect(fetch).toHaveBeenCalledWith('/api/hikes', {
      credentials: 'include',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    expect(result).toEqual(created);
  });

  it('rethrows AbortError and wraps network errors with a friendly message', async () => {
    const abortErr = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    vi.mocked(fetch).mockRejectedValueOnce(abortErr);

    await expect(listHikes()).rejects.toBe(abortErr);

    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(listHikes()).rejects.toThrow('Cannot connect to the hut server. Please try again.');
  });

  it('attaches status, code, and details on non-ok responses with fallback fields', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      makeResponse({
        ok: false,
        status: 422,
        jsonData: {
          error: {
            message: 'Validation failed',
            code: 'VALIDATION_ERROR',
            details: [{ field: 'destination', message: 'Required' }],
          },
        },
      })
    );

    await expect(getHike('abc/123')).rejects.toMatchObject({
      message: 'Validation failed',
      status: 422,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'destination', message: 'Required' }],
    });
    expect(fetch).toHaveBeenCalledWith(
      '/api/hikes/abc%2F123',
      expect.objectContaining({ credentials: 'include' })
    );

    vi.mocked(fetch).mockResolvedValueOnce(
      makeResponse({
        ok: false,
        status: 500,
        rejectJson: true,
      })
    );

    await expect(getHike(5)).rejects.toMatchObject({
      message: 'The hike request could not be completed.',
      status: 500,
      code: undefined,
      details: [],
    });
  });

  it('rejects null JSON body or non-array hike list responses', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: null, rejectJson: true }));
    await expect(getHike(1)).rejects.toThrow('The server returned an invalid response.');

    vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: { items: [] } }));
    await expect(listHikes()).rejects.toThrow('Invalid hike list received.');

    const hikes = [{ id: 1 }];
    const controller = new AbortController();
    vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: hikes }));
    await expect(listHikes(controller.signal)).resolves.toEqual(hikes);
    expect(fetch).toHaveBeenCalledWith('/api/hikes', {
      credentials: 'include',
      signal: controller.signal,
    });
  });

  it('closes a hike using PATCH without a client status or completion time', async () => {
    const closed = { id: 12, status: 'cancelled', completedAt: '2026-12-04T12:00:00Z' };
    const signal = new AbortController().signal;
    vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: closed }));
    await expect(completeHike(12, signal)).resolves.toEqual(closed);
    expect(fetch).toHaveBeenCalledWith('/api/hikes/12/complete', { credentials: 'include', method: 'PATCH', signal });
    for (const body of [{ id: 13, status: 'completed' }, { id: 12, status: 'planned' }]) {
      vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: body }));
      await expect(completeHike(12)).rejects.toThrow('The server did not confirm');
    }
  });

  it('validates catalogue structure across valid entries, null duration, and invalid shapes', async () => {
    const validCatalogue = [
      {
        id: 1,
        destination: 'Seceda',
        departureLocation: 'Ortisei',
        routeDescription: 'Sentiero 2',
        estimatedDurationMin: 180,
        passages: [{ name: 'Col Raiser' }],
      },
      {
        id: 2,
        destination: 'Alpe di Siusi',
        departureLocation: 'Compaccio',
        routeDescription: 'Sentiero 7',
        estimatedDurationMin: null,
        passages: [],
      },
    ];
    vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: validCatalogue }));
    await expect(listHikeCatalogue()).resolves.toEqual(validCatalogue);

    const invalidPayloads = [
      { id: 1 }, // not an array
      [null], // null item
      [{ id: 1.5, destination: 'A', departureLocation: 'B', routeDescription: 'C', estimatedDurationMin: 10, passages: [] }], // non-integer id
      [{ id: 1, destination: 123, departureLocation: 'B', routeDescription: 'C', estimatedDurationMin: 10, passages: [] }], // non-string destination
      [{ id: 1, destination: 'A', departureLocation: null, routeDescription: 'C', estimatedDurationMin: 10, passages: [] }], // non-string departureLocation
      [{ id: 1, destination: 'A', departureLocation: 'B', routeDescription: false, estimatedDurationMin: 10, passages: [] }], // non-string routeDescription
      [{ id: 1, destination: 'A', departureLocation: 'B', routeDescription: 'C', estimatedDurationMin: '120', passages: [] }], // invalid duration
      [{ id: 1, destination: 'A', departureLocation: 'B', routeDescription: 'C', estimatedDurationMin: 10, passages: null }], // non-array passages
      [{ id: 1, destination: 'A', departureLocation: 'B', routeDescription: 'C', estimatedDurationMin: 10, passages: [{}] }], // passage missing string name
    ];

    for (const badPayload of invalidPayloads) {
      vi.mocked(fetch).mockResolvedValueOnce(makeResponse({ jsonData: badPayload }));
      await expect(listHikeCatalogue()).rejects.toThrow('Invalid itinerary catalogue received.');
    }
  });
});