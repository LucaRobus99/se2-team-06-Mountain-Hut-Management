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

    it('builds nested unordered and ordered lists, handles jumps/pop loops and same-depth tag switches', () => {
      const input = [
        '- Root UL',
        '    1. Skipped depth 1 -> depth 2 OL',
        '  - Sibling UL (*)',
        '- Second Root UL after deep nesting',
        '-   ',
      ].join('\n');

      expect(menuToHtml(input)).toBe(
        '<ul>' +
          '<li>Root UL' +
            '<ol><li>Skipped depth 1 -&gt; depth 2 OL</li></ol>' +
            '<ul><li>Sibling UL (*)</li></ul>' +
          '</li>' +
          '<li>Second Root UL after deep nesting</li>' +
          '<li> </li>' +
        '</ul>'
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
        '<iframe src="x"></iframe>',
        '<object data="x"></object>',
        '<embed src="x">',
        '<svg><circle r="5"/></svg>',
        '<math><mi>x</mi></math>',
        '<template><p>hidden</p></template>',
      ].join('');

      expect(htmlToMenuText(html)).toBe('**Bold** and **Strong** and *Italic* and *Em*\nNext line');
    });

    it('reconstructs indented ul and ol items, handles top-level text and non-li children, and handles empty input', () => {
      const html = [
        '<!-- comment node -->',
        '  Top-level text  ',
        '<ul>',
          '<span>ignored span</span>',
          '<li>Polenta<ul><li>Concia</li></ul></li>',
        '</ul>',
        '<ol>',
          '<li>Primo</li>',
          '<li>Secondo</li>',
        '</ol>',
      ].join('');

      expect(htmlToMenuText(html)).toBe(
        'Top-level text\n\n- Polenta\n  - Concia\n\n1. Primo\n2. Secondo'
      );
      expect(htmlToMenuText('')).toBe('');
      expect(htmlToMenuText(null)).toBe('');
    });
  });
});