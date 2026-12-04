import { describe, it, expect } from 'vitest';
import { trimTrailingSlashes } from '../../../../src/utils/strings.js';

describe('trimTrailingSlashes - Black-Box Tests', () => {
  it('removes a single or multiple trailing slashes from URLs and paths', () => {
    expect(trimTrailingSlashes('https://x.io/')).toBe('https://x.io');
    expect(trimTrailingSlashes('https://x.io//')).toBe('https://x.io');
    expect(trimTrailingSlashes('/api/hikes///')).toBe('/api/hikes');
  });

  it('preserves leading and internal slashes while removing only trailing ones', () => {
    expect(trimTrailingSlashes('https://x.io/a//b/')).toBe('https://x.io/a//b');
    expect(trimTrailingSlashes('///path/to/resource//')).toBe('///path/to/resource');
  });

  it('returns the input unchanged when there are no trailing slashes', () => {
    expect(trimTrailingSlashes('https://x.io')).toBe('https://x.io');
    expect(trimTrailingSlashes('plain-text')).toBe('plain-text');
  });

  it('returns an empty string for empty input or slash-only strings', () => {
    expect(trimTrailingSlashes('')).toBe('');
    expect(trimTrailingSlashes('/')).toBe('');
    expect(trimTrailingSlashes('/////')).toBe('');
  });
});