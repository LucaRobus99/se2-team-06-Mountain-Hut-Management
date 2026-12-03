import { describe, it, expect } from 'vitest';
import { menuToHtml } from '../../../src/utils/menuContent.js';

describe('menu formatting', () => {
  it('formats text and nested lists', () => {
    expect(menuToHtml('**Main**\n- Polenta\n  - *Mushrooms*\n- Bread')).toBe('<p><strong>Main</strong></p><ul><li>Polenta<ul><li><em>Mushrooms</em></li></ul></li><li>Bread</li></ul>');
  });
  it('escapes user-supplied markup', () => {
    expect(menuToHtml('<img src=x> & bread')).toBe('<p>&lt;img src=x&gt; &amp; bread</p>');
  });
  it('omits editing comments without breaking nested lists', () => {
    expect(menuToHtml('// Heading note\n- Polenta\n  // Ingredient note\n  - *Mushrooms*\n- Bread')).toBe('<ul><li>Polenta<ul><li><em>Mushrooms</em></li></ul></li><li>Bread</li></ul>');
    expect(menuToHtml('  // Only an editing note')).toBe('');
  });
  it('handles empty content', () => expect(menuToHtml(' \n')).toBe(''));
  it('ignores extra spaces after the list marker', () => {
    expect(menuToHtml('-    Polenta\n1.\tBread')).toBe('<ul><li>Polenta</li></ul><ol><li>Bread</li></ol>');
  });
  it('stays fast on a long run of spaces after a marker (Sonar S8786)', () => {
    const start = Date.now();
    menuToHtml(`-${' '.repeat(50_000)}`);
    expect(Date.now() - start).toBeLessThan(200);
  });
});
