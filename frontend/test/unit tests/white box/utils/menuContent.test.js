import { describe, it, expect } from 'vitest';
import { menuToHtml, htmlToMenuText } from '../../../../src/utils/menuContent.js';

describe('menuContent - White-Box Tests', () => {
  describe('menuToHtml', () => {
    it('escapes HTML entities before applying inline bold and italic formatting', () => {
      const input = '**Bold & <tag>** with *italic > "quote"* and CRLF\r\nsecond line';
      expect(menuToHtml(input)).toBe(
        '<p><strong>Bold &amp; &lt;tag&gt;</strong> with <em>italic &gt; "quote"</em> and CRLF</p>' +
          '<p>second line</p>'
      );
    });

    it('ignores comment lines starting with // (including leading whitespace) and resets list stack on paragraphs', () => {
      const input = [
        '  // internal note not shown',
        '- First item',
        '// mid-list note',
        'Paragraph breaks list',
        '- After break',
      ].join('\n');

      expect(menuToHtml(input)).toBe(
        '<ul><li>First item</li></ul>' +
          '<p>Paragraph breaks list</p>' +
          '<ul><li>After break</li></ul>'
      );
    });

    it('builds nested unordered and ordered lists, handles same-depth list tag switches, and preserves whitespace-only list items', () => {
      const input = [
        '- Root UL',
        '  - Child UL',
        '    1. Deep OL 1',
        '    2. Deep OL 2',
        '  * Sibling UL (*)',
        '1. Root OL',
        '  - Nested UL under OL',
        '-   ',
      ].join('\n');

      expect(menuToHtml(input)).toBe(
        '<ul>' +
          '<li>Root UL' +
            '<ul>' +
              '<li>Child UL' +
                '<ol><li>Deep OL 1</li><li>Deep OL 2</li></ol>' +
              '</li>' +
              '<li>Sibling UL (*)</li>' +
            '</ul>' +
          '</li>' +
        '</ul>' +
        '<ol>' +
          '<li>Root OL<ul><li>Nested UL under OL</li></ul></li>' +
        '</ol>' +
        '<ul><li> </li></ul>'
      );

      const sameDepthSwitch = ['- Bullet', '1. Numbered'].join('\n');
      expect(menuToHtml(sameDepthSwitch)).toBe('<ul><li>Bullet</li></ul><ol><li>Numbered</li></ol>');
    });
  });

  describe('htmlToMenuText', () => {
    it('converts bold, italic, and br tags back to editor text syntax and ignores blocked tags', () => {
      const html = [
        '<p><b>Bold</b> and <strong>Strong</strong> and <i>Italic</i> and <em>Em</em><br>Next line</p>',
        '<script>alert(1)</script>',
        '<style>.x{}</style>',
        '<svg><circle r="5"/></svg>',
      ].join('');

      expect(htmlToMenuText(html)).toBe('**Bold** and **Strong** and *Italic* and *Em*\nNext line');
    });

    it('reconstructs indented ul and ol items, ignores non-element/non-text nodes, and handles empty input', () => {
      const html = [
        '<!-- comment node -->',
        '<ul>',
          '<li>Polenta<ul><li>Concia</li></ul></li>',
        '</ul>',
        '<ol>',
          '<li>Primo</li>',
          '<li>Secondo</li>',
        '</ol>',
      ].join('');

      expect(htmlToMenuText(html)).toBe(
        '- Polenta\n  - Concia\n\n1. Primo\n2. Secondo'
      );
      expect(htmlToMenuText('')).toBe('');
      expect(htmlToMenuText(null)).toBe('');
    });
  });
});