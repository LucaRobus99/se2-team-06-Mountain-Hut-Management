import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createPredefinedHikeDao } from '../../../../src/dao/predefinedHikeDao.js';
import { createExecutorOf } from '../../../../src/dao/executor.js';

vi.mock('../../../../src/dao/executor.js', () => ({
  createExecutorOf: vi.fn(),
}));

describe('predefinedHikeDao - White-Box Tests', () => {
  const defaultExec = { query: vi.fn() };
  const overrideExec = { query: vi.fn() };
  let executorOfMock;

  beforeEach(() => {
    vi.clearAllMocks();
    executorOfMock = vi.fn((args) => ({
      db: args.length > 0 ? overrideExec : defaultExec,
    }));
    vi.mocked(createExecutorOf).mockReturnValue(executorOfMock);
  });

  it('returns an empty array when no rows are returned', async () => {
    defaultExec.query.mockResolvedValueOnce({ rows: [] });
    const dao = createPredefinedHikeDao(defaultExec);

    const result = await dao.listAll();

    expect(createExecutorOf).toHaveBeenCalledWith(defaultExec);
    expect(executorOfMock).toHaveBeenCalledWith([]);
    expect(result).toEqual([]);
  });

  it('maps snake_case columns to camelCase and applies nullish fallbacks', async () => {
    defaultExec.query.mockResolvedValueOnce({
      rows: [
        {
          id: 1,
          destination: 'Seceda',
          departure_location: 'Ortisei',
          route: 'Sentiero 2',
          passage_points: ['Col Raiser', 'Baita Odles'],
          estimated_duration_min: 180,
        },
        {
          id: 2,
          destination: 'Alpe di Siusi',
          departure_location: 'Compaccio',
          route: 'Sentiero 7',
          passage_points: null,
          estimated_duration_min: undefined,
        },
        {
          id: 3,
          destination: 'Rifugio Firenze',
          departure_location: 'Santa Cristina',
          route: 'Sentiero 14',
          passage_points: undefined,
          estimated_duration_min: 0,
        },
      ],
    });

    const dao = createPredefinedHikeDao(defaultExec);
    const result = await dao.listAll();

    expect(result).toEqual([
      {
        id: 1,
        destination: 'Seceda',
        departureLocation: 'Ortisei',
        route: 'Sentiero 2',
        passagePoints: ['Col Raiser', 'Baita Odles'],
        estimatedDurationMin: 180,
      },
      {
        id: 2,
        destination: 'Alpe di Siusi',
        departureLocation: 'Compaccio',
        route: 'Sentiero 7',
        passagePoints: [],
        estimatedDurationMin: null,
      },
      {
        id: 3,
        destination: 'Rifugio Firenze',
        departureLocation: 'Santa Cristina',
        route: 'Sentiero 14',
        passagePoints: [],
        estimatedDurationMin: 0,
      },
    ]);
  });

  it('forwards extra arguments to executorOf to use an overridden executor', async () => {
    const txClient = { name: 'txClient' };
    overrideExec.query.mockResolvedValueOnce({ rows: [] });
    const dao = createPredefinedHikeDao(defaultExec);

    await dao.listAll(txClient);

    expect(executorOfMock).toHaveBeenCalledWith([txClient]);
    expect(overrideExec.query).toHaveBeenCalledTimes(1);
    expect(defaultExec.query).not.toHaveBeenCalled();
  });

  it('propagates errors thrown by query execution', async () => {
    const dbError = new Error('relation "predefined_hikes" does not exist');
    defaultExec.query.mockRejectedValueOnce(dbError);
    const dao = createPredefinedHikeDao(defaultExec);

    await expect(dao.listAll()).rejects.toThrow('relation "predefined_hikes" does not exist');
  });
});