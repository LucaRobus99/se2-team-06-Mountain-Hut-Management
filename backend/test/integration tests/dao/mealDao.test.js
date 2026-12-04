import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createMealDao } from '../../../src/dao/mealDao.js';
import { createTestDb } from '../helpers/dbHelper.js';

describe('mealDao - Integration Tests', () => {
  let db;
  let dao;

  beforeEach(async () => {
    db = createTestDb();
    await db.ready();
    dao = createMealDao(db);
  });

  afterEach(async () => {
    await db.close();
  });

  it('finds seeded or inserted meal rows by id and by meal_type', async () => {
    const inserted = await db.query(
      `INSERT INTO meals (meal_type) VALUES ('lunch')
       ON CONFLICT (meal_type) DO UPDATE SET meal_type = EXCLUDED.meal_type
       RETURNING id, meal_type AS "mealType"`
    );
    const meal = inserted.rows[0];

    await expect(dao.findById(meal.id)).resolves.toEqual(meal);
    await expect(dao.findByType('lunch')).resolves.toEqual(meal);
    await expect(dao.findById(999999)).resolves.toBeNull();
    await expect(dao.findByType('nonexistent-meal')).resolves.toBeNull();
  });

  it('executes inside a database transaction when tx is passed', async () => {
    await db.transaction(async (tx) => {
      const { rows } = await tx.query(
        `INSERT INTO meals (meal_type) VALUES ('dinner')
         ON CONFLICT (meal_type) DO UPDATE SET meal_type = EXCLUDED.meal_type
         RETURNING id, meal_type AS "mealType"`
      );
      const created = rows[0];

      await expect(dao.findById(tx, created.id)).resolves.toEqual(created);
      await expect(dao.findByType(tx, 'dinner')).resolves.toEqual(created);
    });
  });

  it('enforces allowed meal_type check constraint at database level', async () => {
    await expect(
      db.query(`INSERT INTO meals (meal_type) VALUES ('brunch')`)
    ).rejects.toThrow();
  });
});