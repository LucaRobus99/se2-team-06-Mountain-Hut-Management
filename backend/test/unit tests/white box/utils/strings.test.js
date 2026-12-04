import { describe, it, expect } from 'vitest';
import { trimTrailingSlashes } from '../../../../src/utils/strings.js';

describe('trimTrailingSlashes - White-Box Tests', () => {
  it('enters the while loop and decrements end across consecutive trailing slashes', () => {
    expect(trimTrailingSlashes('abc///')).toBe('abc');
  });

  it('terminates the loop at end === 0 when the entire string consists of slashes', () => {
    expect(trimTrailingSlashes('////')).toBe('');
  });

  it('skips the while loop when the last character is not "/"', () => {
    expect(trimTrailingSlashes('/abc/def')).toBe('/abc/def');
    expect(trimTrailingSlashes('')).toBe('');
  });

  it('coerces non-string values via String(value)', () => {
    expect(trimTrailingSlashes(null)).toBe('null');
    expect(trimTrailingSlashes(undefined)).toBe('undefined');
    expect(trimTrailingSlashes(123)).toBe('123');
    expect(trimTrailingSlashes({ toString: () => 'https://example.org//' })).toBe(
      'https://example.org'
    );
  });
});