import { describe, it, expect } from 'vitest';
import { validateMenuInput } from '../../../../src/services/menuValidation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('menuValidation - Black-Box Tests', () => {
  it('accepts a menu with bold, italic and nested lists', () => {
    const content = '<p><strong>STARTERS</strong></p><ul><li>Cured meats<ul><li><em>Speck</em></li></ul></li></ul>';
    expect(validateMenuInput({ name: 'Alpine lunch', content })).toEqual({ name: 'Alpine lunch', content });
  });

  it('accepts plain text', () => {
    expect(validateMenuInput({ name: 'Plain', content: 'Bread and jam' }).content).toBe('Bread and jam');
  });

  it('rejects a missing or blank name or content', () => {
    expect(() => validateMenuInput({ name: '', content: 'x' })).toThrow(ValidationError);
    expect(() => validateMenuInput({ name: 'x', content: '  ' })).toThrow(ValidationError);
    expect(() => validateMenuInput({ name: 'x' })).toThrow(ValidationError);
  });

  it('removes scripts, event handlers and links instead of storing them', () => {
    const { content } = validateMenuInput({
      name: 'x',
      content: '<p onmouseover="steal()">Soup</p><script>alert(1)</script><a href="javascript:x">y</a>',
    });
    expect(content).toBe('<p>Soup</p>y');
  });
});
