import { describe, it, expect } from 'vitest';
import { createPredefinedHikeDao } from '../../../src/dao/predefinedHikeDao.js';

function createInMemoryHikeDb(initialRows = []) {
  const executedQueries = [];
  const pool = {
    async query(sql, params = []) {
      executedQueries.push({ target: 'pool', sql, params });
      return { rows: [...initialRows] };
    },
  };
  const client = {
    async query(sql, params = []) {
      executedQueries.push({ target: 'client', sql, params });
      return { rows: [...initialRows] };
    },
  };
  return { pool, client, executedQueries };
}

describe('predefinedHikeDao - Integration Tests', () => {
  it('executes ordered read query through real executorOf and returns normalized hike catalog', async () => {
    const { pool, executedQueries } = createInMemoryHikeDb([
      {
        id: 10,
        destination: 'Rifugio Odle',
        departure_location: 'Malga Zannes',
        route: 'Sentiero 36',
        passage_points: ['Malga Glatsch'],
        estimated_duration_min: 150,
      },
      {
        id: 4,
        destination: 'Seceda',
        departure_location: 'Ortisei',
        route: 'Sentiero 1',
        passage_points: null,
        estimated_duration_min: null,
      },
    ]);

    const dao = createPredefinedHikeDao(pool);
    const hikes = await dao.listAll();

    expect(executedQueries).toHaveLength(1);
    expect(executedQueries[0].target).toBe('pool');
    expect(executedQueries[0].sql).toMatch(
      /SELECT\s+id,\s*destination,\s*departure_location,\s*route,\s*passage_points,\s*estimated_duration_min\s+FROM\s+predefined_hikes\s+ORDER\s+BY\s+destination,\s*id/i
    );

    expect(hikes).toEqual([
      {
        id: 10,
        destination: 'Rifugio Odle',
        departureLocation: 'Malga Zannes',
        route: 'Sentiero 36',
        passagePoints: ['Malga Glatsch'],
        estimatedDurationMin: 150,
      },
      {
        id: 4,
        destination: 'Seceda',
        departureLocation: 'Ortisei',
        route: 'Sentiero 1',
        passagePoints: [],
        estimatedDurationMin: null,
      },
    ]);
  });

  it('uses an explicit client connection when passed to listAll', async () => {
    const { pool, client, executedQueries } = createInMemoryHikeDb([
      {
        id: 1,
        destination: 'Sassolungo',
        departure_location: 'Passo Sella',
        route: 'Friedrich August',
        passage_points: ['Rifugio Sandro Pertini'],
        estimated_duration_min: 210,
      },
    ]);

    const dao = createPredefinedHikeDao(pool);
    const hikes = await dao.listAll(client);

    expect(executedQueries).toHaveLength(1);
    expect(executedQueries[0].target).toBe('client');
    expect(hikes).toHaveLength(1);
    expect(hikes[0].departureLocation).toBe('Passo Sella');
  });

  it('maps null or undefined rows to null via toRow', async () => {
    const { pool } = createInMemoryHikeDb([null, undefined]);
    const dao = createPredefinedHikeDao(pool);

    const hikes = await dao.listAll();

    expect(hikes).toEqual([null, null]);
  });
});
