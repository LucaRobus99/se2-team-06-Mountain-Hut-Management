import { describe, it, expect } from 'vitest';
import {
  validateMenuInput,
  sanitizeRichText,
  MAX_MENU_NAME_LENGTH,
  MAX_MENU_CONTENT_LENGTH,
} from '../../../../src/services/menuValidation.js';
import { ValidationError } from '../../../../src/errors/AppError.js';

function fieldsOf(fn) {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ValidationError);
    return err.details.map((d) => `${d.field}:${d.rule}`);
  }
  throw new Error('expected a ValidationError');
}

describe('menuValidation - White-Box Tests', () => {
  describe('validateMenuInput', () => {
    it('trims the name and sanitizes the content', () => {
      expect(validateMenuInput({ name: '  Alpine  ', content: '  <p>Soup</p>  ' })).toEqual({
        name: 'Alpine',
        content: '<p>Soup</p>',
      });
    });

    it('collects every invalid field at once', () => {
      expect(fieldsOf(() => validateMenuInput({}))).toEqual([
        'name:required',
        'content:required',
      ]);
      expect(fieldsOf(() => validateMenuInput({ name: 5, content: '   ' }))).toEqual([
        'name:required',
        'content:required',
      ]);
      expect(fieldsOf(() => validateMenuInput())).toEqual([
        'name:required',
        'content:required',
      ]);
    });

    it('applies the length limits', () => {
      expect(
        fieldsOf(() =>
          validateMenuInput({ name: 'a'.repeat(MAX_MENU_NAME_LENGTH + 1), content: 'x' })
        )
      ).toEqual(['name:too_long']);
      expect(
        validateMenuInput({ name: ` ${'a'.repeat(MAX_MENU_NAME_LENGTH)} `, content: 'x' }).name
      ).toHaveLength(MAX_MENU_NAME_LENGTH);
      expect(
        fieldsOf(() =>
          validateMenuInput({ name: 'a', content: 'x'.repeat(MAX_MENU_CONTENT_LENGTH + 1) })
        )
      ).toEqual(['content:too_long']);
    });

    it('rejects content that is empty once unsafe markup is removed', () => {
      expect(
        fieldsOf(() => validateMenuInput({ name: 'a', content: '<script>alert(1)</script>' }))
      ).toEqual(['content:required']);
      expect(
        fieldsOf(() => validateMenuInput({ name: 'a', content: '<p>&nbsp;</p>' }))
      ).toEqual(['content:required']);
    });

    it('in partial mode accepts missing fields but still validates present ones', () => {
      expect(validateMenuInput({}, { partial: true })).toEqual({
        name: undefined,
        content: undefined,
      });
      expect(validateMenuInput({ content: '<b>x</b>' }, { partial: true })).toEqual({
        name: undefined,
        content: '<b>x</b>',
      });
      expect(fieldsOf(() => validateMenuInput({ name: '' }, { partial: true }))).toEqual([
        'name:required',
      ]);
      expect(fieldsOf(() => validateMenuInput({ content: null }, { partial: true }))).toEqual([
        'content:required',
      ]);
    });
  });

  describe('sanitizeRichText (allow-list)', () => {
    it('keeps the allowed formatting tags and drops their attributes', () => {
      expect(
        sanitizeRichText(
          '<P class="x">a</P><Strong style="c">b</Strong><br/><ul><li><em>c</em></li></ul><ol><li><i>d</i></li></ol><b>e</b>'
        )
      ).toBe(
        '<p>a</p><strong>b</strong><br><ul><li><em>c</em></li></ul><ol><li><i>d</i></li></ol><b>e</b>'
      );
    });

    it('removes dangerous elements with their content, other tags and comments', () => {
      expect(
        sanitizeRichText(
          'a<script>x()</script>b<style>p{}</style>c<iframe src=y></iframe>d<svg onload=z><circle/></svg>e'
        )
      ).toBe('abcde');
      expect(
        sanitizeRichText(
          '<a href="javascript:alert(1)">link</a><img src=x onerror=alert(1)><!-- note -->ok'
        )
      ).toBe('linkok');
      expect(sanitizeRichText('<script>never closed')).toBe('');
    });

    it('cannot be bypassed with attributes, case or malformed tags', () => {
      expect(sanitizeRichText('<p onclick="a>b">x</p>')).toBe('<p>b"&gt;x</p>');
      expect(sanitizeRichText('<ScRiPt>x</sCrIpT>ok')).toBe('ok');
      expect(sanitizeRichText('1 < 2 and 3 > 2')).toBe('1 &lt; 2 and 3 &gt; 2');
      expect(sanitizeRichText('<<b>>')).toBe('&lt;<b>&gt;');
    });

    it('leaves plain text and entities unchanged', () => {
      expect(sanitizeRichText('Polenta &amp; funghi')).toBe('Polenta &amp; funghi');
    });
  });

  it('accepts content at exact MAX_MENU_CONTENT_LENGTH boundary', () => {
    const exact = 'a'.repeat(MAX_MENU_CONTENT_LENGTH);
    expect(validateMenuInput({ name: 'Exact', content: exact })).toEqual({
      name: 'Exact',
      content: exact,
    });
  });

  it('drops all remaining DROP_WITH_CONTENT elements and unclosed HTML comments', () => {
    const dangerous = [
      '<object data="x">bad</object>',
      '<embed src="x">',
      '<math><mi>x</mi></math>',
      '<template><p>hidden</p></template>',
      '<noscript>fallback</noscript>',
      '<textarea>secret</textarea>',
      '<title>Doc</title>',
      '<!-- unclosed comment',
    ].join('');

    expect(sanitizeRichText(dangerous)).toBe('');
  });
});