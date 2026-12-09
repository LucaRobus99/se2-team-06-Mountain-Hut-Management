import { expect } from 'vitest';

/** Resolves to the error a promise rejects with; fails the test if it resolves. */
export function rejectionOf(promise) {
  return promise.then(
    () => expect.fail('Expected the promise to reject'),
    (error) => error,
  );
}
