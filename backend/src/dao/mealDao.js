import { createExecutorOf } from './executor.js';

/** Meal categories (breakfast, lunch, aperitivo, dinner). */
export function createMealDao(db) {
  const executorOf = createExecutorOf(db);

  return {
    async findById(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        'SELECT id, meal_type AS "mealType" FROM meals WHERE id = $1',
        [a[0]]
      );
      return rows[0] ?? null;
    },

    async findByType(...args) {
      const { db: exec, args: a } = executorOf(args);
      const { rows } = await exec.query(
        'SELECT id, meal_type AS "mealType" FROM meals WHERE meal_type = $1',
        [a[0]]
      );
      return rows[0] ?? null;
    },
  };
}
