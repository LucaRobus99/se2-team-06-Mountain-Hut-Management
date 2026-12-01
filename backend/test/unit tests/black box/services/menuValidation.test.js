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

  it('supports partial updates and still rejects invalid fields when present', () => {
    expect(validateMenuInput({ name: '  New Name  ' }, { partial: true })).toEqual({
      name: 'New Name',
      content: undefined,
    });
    expect(validateMenuInput({ content: '<p>Updated</p>' }, { partial: true })).toEqual({
      name: undefined,
      content: '<p>Updated</p>',
    });
    expect(validateMenuInput({}, { partial: true })).toEqual({
      name: undefined,
      content: undefined,
    });
    expect(() => validateMenuInput({ name: '   ' }, { partial: true })).toThrow(ValidationError);
    expect(() => validateMenuInput({ content: '   ' }, { partial: true })).toThrow(ValidationError);
  });

  it('rejects names or content exceeding maximum allowed length', () => {
    expect(() =>
      validateMenuInput({ name: 'a'.repeat(101), content: 'Valid dish' })
    ).toThrow(ValidationError);

    expect(() =>
      validateMenuInput({ name: 'Valid name', content: 'a'.repeat(20_001) })
    ).toThrow(ValidationError);
  });

  it('rejects content that becomes empty after stripping tags', () => {
    expect(() =>
      validateMenuInput({ name: 'Empty dish', content: '<script>alert(1)</script>' })
    ).toThrow(ValidationError);

    expect(() =>
      validateMenuInput({ name: 'Blank paragraph', content: '<p>   </p><br>' })
    ).toThrow(ValidationError);
  });
  
});
