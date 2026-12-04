import { describe, it, expect } from 'vitest';
import {
  validateMenuInput,
  sanitizeRichText,
  MAX_MENU_NAME_LENGTH,
  MAX_MENU_CONTENT_LENGTH,
} from '../../../../src/services/menuValidation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

describe('menuValidation - Black-Box Tests', () => {
  it('accepts a menu with bold, italic and nested lists', () => {
    const content =
      '<p><strong>STARTERS</strong></p><ul><li>Cured meats<ul><li><em>Speck</em></li></ul></li></ul>';
    expect(validateMenuInput({ name: 'Alpine lunch', content })).toEqual({
      name: 'Alpine lunch',
      content,
    });
  });

  it('accepts plain text', () => {
    expect(validateMenuInput({ name: 'Plain', content: 'Bread and jam' }).content).toBe(
      'Bread and jam'
    );
  });

  it('rejects a missing or blank name or content with structured validation details', () => {
    for (const input of [
      { name: '', content: 'x' },
      { name: 'x', content: '  ' },
      { name: 'x' },
    ]) {
      expect(() => validateMenuInput(input)).toThrow(ValidationError);
    }

    try {
      validateMenuInput({ name: '  ', content: '' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.code).toBe('VALIDATION_ERROR');
      expect(err.details).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: 'name', rule: 'required' }),
          expect.objectContaining({ field: 'content', rule: 'required' }),
        ])
      );
    }
  });

  it('removes scripts, event handlers, comments and links instead of storing them', () => {
    const { content } = validateMenuInput({
      name: 'x',
      content:
        '<!-- secret --><p onmouseover="steal()">Soup</p><script>alert(1)</script><a href="javascript:x">y</a>',
    });
    expect(content).toBe('<p>Soup</p>y');
  });

  it('normalizes break tags and escapes stray angle brackets in text', () => {
    expect(sanitizeRichText('<p>Line 1<br/>Line 2</p>')).toBe('<p>Line 1<br>Line 2</p>');
    expect(
      validateMenuInput({
        name: 'Timing',
        content: '<p>Cook time &lt; 30m and temp &gt; 80C</p>',
      }).content
    ).toBe('<p>Cook time &lt; 30m and temp &gt; 80C</p>');
    expect(
      validateMenuInput({
        name: 'Raw brackets',
        content: '<p>Portions: 2 < 4 and 6 > 3</p>',
      }).content
    ).toBe('<p>Portions: 2 &lt; 4 and 6 &gt; 3</p>');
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

  it('accepts exact boundary lengths and rejects values exceeding maximum allowed length', () => {
    expect(
      validateMenuInput({
        name: 'a'.repeat(MAX_MENU_NAME_LENGTH),
        content: 'b'.repeat(MAX_MENU_CONTENT_LENGTH),
      })
    ).toEqual({
      name: 'a'.repeat(MAX_MENU_NAME_LENGTH),
      content: 'b'.repeat(MAX_MENU_CONTENT_LENGTH),
    });

    try {
      validateMenuInput({ name: 'a'.repeat(MAX_MENU_NAME_LENGTH + 1), content: 'Valid dish' });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual([
        expect.objectContaining({ field: 'name', rule: 'too_long' }),
      ]);
    }

    try {
      validateMenuInput({
        name: 'Valid name',
        content: 'a'.repeat(MAX_MENU_CONTENT_LENGTH + 1),
      });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ValidationError);
      expect(err.details).toEqual([
        expect.objectContaining({ field: 'content', rule: 'too_long' }),
      ]);
    }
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