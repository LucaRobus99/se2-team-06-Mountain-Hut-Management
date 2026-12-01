import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import MenuContent from '../../../src/components/MenuContent.jsx';

describe('MenuContent - Component Tests', () => {
  it('renders plain text and handles empty or missing content safely', () => {
    const { container, rerender } = render(<MenuContent content="Polenta concia e cervo" />);

    const wrapper = container.querySelector('.menu-rich-content');
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveTextContent('Polenta concia e cervo');

    rerender(<MenuContent content="" />);
    expect(container.querySelector('.menu-rich-content')).toBeEmptyDOMElement();

    rerender(<MenuContent />);
    expect(container.querySelector('.menu-rich-content')).toBeEmptyDOMElement();
  });

  it('preserves allowed rich-text elements and lists while stripping attributes', () => {
    const html = `
      <p class="intro" data-test="1"><strong>Primi</strong> e <em>secondi</em><br>piatti</p>
      <ul style="color: red">
        <li>Canederli</li>
        <li><b>Goulash</b></li>
      </ul>
      <ol><li>Strudel</li></ol>
    `;

    const { container } = render(<MenuContent content={html} />);
    const wrapper = container.querySelector('.menu-rich-content');

    expect(wrapper.querySelector('p')).not.toHaveAttribute('class');
    expect(wrapper.querySelector('p')).not.toHaveAttribute('data-test');
    expect(wrapper.querySelector('strong')).toHaveTextContent('Primi');
    expect(wrapper.querySelector('em')).toHaveTextContent('secondi');
    expect(wrapper.querySelector('br')).not.toBeNull();
    expect(wrapper.querySelector('ul')).not.toHaveAttribute('style');
    expect(wrapper.querySelectorAll('ul > li')).toHaveLength(2);
    expect(wrapper.querySelector('ul > li > b')).toHaveTextContent('Goulash');
    expect(wrapper.querySelector('ol > li')).toHaveTextContent('Strudel');
  });

  it('discards dangerous or forbidden tags completely', () => {
    const dangerousHtml = `
      <p>Menu valido</p>
      <script>window.__xss = true;</script>
      <style>body { display: none; }</style>
      <iframe src="https://evil.example"></iframe>
      <object data="evil.swf"></object>
      <embed src="evil.swf">
      <svg><circle r="10" /></svg>
      <math><mi>x</mi></math>
      <template><div>Hidden template</div></template>
    `;

    const { container } = render(<MenuContent content={dangerousHtml} />);

    expect(screen.getByText('Menu valido')).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('style')).toBeNull();
    expect(container.querySelector('iframe')).toBeNull();
    expect(container.querySelector('object')).toBeNull();
    expect(container.querySelector('embed')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelector('math')).toBeNull();
    expect(container.querySelector('template')).toBeNull();
    expect(container.querySelector('.menu-rich-content')).not.toHaveTextContent('Hidden template');
  });

  it('falls back to span for non-discarded tags outside the allowlist', () => {
    const html = '<section id="sec"><h3>Titolo</h3><a href="https://example.com">Link</a></section>';

    const { container } = render(<MenuContent content={html} />);
    const wrapper = container.querySelector('.menu-rich-content');

    expect(container.querySelector('section')).toBeNull();
    expect(container.querySelector('h3')).toBeNull();
    expect(container.querySelector('a')).toBeNull();

    const spans = wrapper.querySelectorAll('span');
    expect(spans.length).toBeGreaterThanOrEqual(3);
    expect(wrapper).toHaveTextContent('Titolo');
    expect(wrapper).toHaveTextContent('Link');
  });
});