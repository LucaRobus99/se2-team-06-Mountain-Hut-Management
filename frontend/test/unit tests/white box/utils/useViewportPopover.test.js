import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render } from '@testing-library/react';
import { createElement, useRef } from 'react';
import useViewportPopover, { fitViewportPopover } from '../../../../src/utils/useViewportPopover.js';

function setBox(element, { width = 0, height = 0, left = 0, top = 0, right, bottom, offsetWidth }) {
  const resolvedRight = right ?? left + width;
  const resolvedBottom = bottom ?? top + height;

  Object.defineProperty(element, 'offsetWidth', {
    configurable: true,
    get: () => (offsetWidth !== undefined ? offsetWidth : width),
  });

  vi.spyOn(element, 'getBoundingClientRect').mockImplementation(() => ({
    x: left,
    y: top,
    left,
    top,
    right: resolvedRight,
    bottom: resolvedBottom,
    width,
    height,
    toJSON: () => ({}),
  }));
}

function PopoverHarness({ open = true, preferred = 'auto', onMountRefs }) {
  const anchorRef = useRef(null);
  const panelRef = useRef(null);

  useViewportPopover(open, anchorRef, panelRef, preferred);

  return createElement(
    'div',
    { 'data-testid': 'scroll-container', style: { overflowY: 'auto', overflowX: 'hidden' } },
    createElement('button', { ref: anchorRef, type: 'button' }, 'Anchor'),
    createElement(
      'div',
      {
        ref: (node) => {
          panelRef.current = node;
          if (node && onMountRefs) {
            onMountRefs(anchorRef.current, node);
          }
        },
        'data-testid': 'popover-panel',
        style: {
          width: '240px',
          maxHeight: '300px',
          minWidth: '280px',
          left: '12px',
          top: '4px',
        },
      },
      'Panel'
    )
  );
}

describe('useViewportPopover & fitViewportPopover - White-Box Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1024 });
    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 768 });
    vi.spyOn(document.documentElement, 'getBoundingClientRect').mockReturnValue({
      right: 1024,
      width: 1024,
      height: 768,
      top: 0,
      left: 0,
      bottom: 768,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    });
    vi.stubGlobal(
      'requestAnimationFrame',
      vi.fn((cb) => {
        cb();
        return 1;
      })
    );
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('returns early when anchor or panel is missing or has zero width', () => {
    const anchor = document.createElement('button');
    const panel = document.createElement('div');
    document.body.append(anchor, panel);

    expect(() => fitViewportPopover(null, panel)).not.toThrow();
    expect(() => fitViewportPopover(anchor, null)).not.toThrow();

    setBox(anchor, { width: 0, height: 30, left: 10, top: 10 });
    setBox(panel, { width: 120, height: 80, left: 10, top: 45 });
    fitViewportPopover(anchor, panel);
    expect(panel.style.left).toBe('');

    setBox(anchor, { width: 100, height: 30, left: 10, top: 10 });
    setBox(panel, { width: 0, height: 80, left: 10, top: 45, offsetWidth: 0 });
    fitViewportPopover(anchor, panel);
    expect(panel.style.left).toBe('');
  });

  it('positions below anchor by default, clamps scroll container bounds, and resets minWidth when needed', () => {
    const scroller = document.createElement('div');
    scroller.style.overflowX = 'scroll';
    scroller.style.overflowY = 'auto';
    const anchor = document.createElement('button');
    const panel = document.createElement('div');
    panel.style.minWidth = '600px';
    panel.style.maxHeight = '400px';
    scroller.append(anchor, panel);
    document.body.appendChild(scroller);

    setBox(scroller, { width: 300, height: 500, left: 50, top: 40 });
    setBox(anchor, { width: 90, height: 32, left: 70, top: 80 });

    let rectCalls = 0;
    Object.defineProperty(panel, 'offsetWidth', { configurable: true, get: () => 200 });
    vi.spyOn(panel, 'getBoundingClientRect').mockImplementation(() => {
      rectCalls += 1;
      if (rectCalls <= 2) {
        return { left: 70, top: 120, right: 470, bottom: 280, width: 400, height: 160 };
      }
      return { left: 50, top: 120, right: 350, bottom: 240, width: 300, height: 120 };
    });

    fitViewportPopover(anchor, panel, 'auto');

    expect(panel.style.maxWidth).toBe('146px');
    expect(panel.style.width).toBe('146px');
    expect(panel.style.minWidth).toBe('0px');
    expect(panel.style.overflowY).toBe('auto');
    expect(panel.style.overscrollBehavior).toBe('contain');
    expect(panel.style.top).toBe('calc(100% + 7px)');
    expect(panel.style.bottom).toBe('auto');
  });

  it('places popover above when preferred is above and enough space exists, or when below has less room', () => {
    const anchor = document.createElement('button');
    const panel = document.createElement('div');
    document.body.append(anchor, panel);

    Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 300 });
    setBox(anchor, { width: 100, height: 30, left: 20, top: 220 });
    Object.defineProperty(panel, 'offsetWidth', { configurable: true, get: () => 150 });

    let call = 0;
    vi.spyOn(panel, 'getBoundingClientRect').mockImplementation(() => {
      call += 1;
      if (call <= 2) return { left: 20, top: 257, right: 170, bottom: 337, width: 150, height: 80 };
      return { left: 20, top: 150, right: 170, bottom: 210, width: 150, height: 60 };
    });

    fitViewportPopover(anchor, panel, 'above');

    expect(panel.style.top).toBe('auto');
    expect(panel.style.bottom).toBe('calc(100% + 7px)');
  });

  it('handles non-finite maxHeight and clamps horizontal position on the right edge', () => {
    const anchor = document.createElement('button');
    const panel = document.createElement('div');
    panel.style.maxHeight = 'none';
    document.body.append(anchor, panel);

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 400 });
    setBox(anchor, { width: 100, height: 30, left: 320, top: 40 });
    Object.defineProperty(panel, 'offsetWidth', { configurable: true, get: () => 180 });

    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue({
      left: 320,
      top: 77,
      right: 500,
      bottom: 177,
      width: 180,
      height: 100,
    });

    fitViewportPopover(anchor, panel, 'auto');

    expect(Number.parseFloat(panel.style.maxHeight)).toBeGreaterThan(0);
    expect(panel.style.left).toBe('-108px');
  });

  it('keeps an upward calendar below the sticky public navbar', () => {
    const shell = document.createElement('div');
    shell.className = 'app-shell';
    const header = document.createElement('header');
    header.className = 'eh-navbar';
    header.style.position = 'sticky';
    const anchor = document.createElement('button');
    const panel = document.createElement('div');
    shell.append(header, anchor, panel);
    document.body.append(shell);
    try {
      Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 500 });
      setBox(header, { width: 1024, height: 85, top: 0 });
      setBox(anchor, { width: 200, height: 40, top: 350, left: 20 });
      setBox(panel, { width: 220, height: 240, top: 103, left: 20 });
      fitViewportPopover(anchor, panel, 'above');
      expect(panel.style.maxHeight).toBe('250px');
      expect(panel.style.bottom).toBe('calc(100% + 7px)');
    } finally { shell.remove(); }
  });

  it('uses the visible area when neither side has enough room at high zoom', () => {
    const shell = document.createElement('div');
    shell.className = 'app-shell';
    const header = document.createElement('header');
    header.className = 'eh-navbar';
    header.style.position = 'sticky';
    const anchor = document.createElement('button');
    const panel = document.createElement('div');
    shell.append(header, anchor, panel);
    document.body.append(shell);
    try {
      Object.defineProperty(window, 'innerHeight', { writable: true, configurable: true, value: 300 });
      setBox(header, { width: 1024, height: 80, top: 0 });
      setBox(anchor, { width: 200, height: 40, top: 160, left: 20 });
      setBox(panel, { width: 200, height: 204, top: 160, left: 20 });
      fitViewportPopover(anchor, panel);
      expect(panel.style.maxHeight).toBe('204px');
      expect(panel.style.top).toBe('-72px');
      expect(panel.style.bottom).toBe('auto');
      expect(panel.style.overflowY).toBe('auto');
    } finally { shell.remove(); }
  });

  it('schedules repositioning on external scroll/resize, ignores internal panel scroll, and restores styles on cleanup', () => {
    let capturedAnchor;
    let capturedPanel;

    const { getByTestId, unmount } = render(
      createElement(PopoverHarness, {
        open: true,
        onMountRefs: (a, p) => {
          capturedAnchor = a;
          capturedPanel = p;
          setBox(a, { width: 100, height: 30, left: 50, top: 50 });
          setBox(p, { width: 120, height: 90, left: 50, top: 87 });
        },
      })
    );

    const panel = getByTestId('popover-panel');
    expect(capturedAnchor).toBeTruthy();
    expect(capturedPanel).toBe(panel);

    vi.mocked(requestAnimationFrame).mockClear();

    fireEvent.scroll(panel);
    expect(requestAnimationFrame).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(requestAnimationFrame).toHaveBeenCalledTimes(1);
    expect(cancelAnimationFrame).toHaveBeenCalled();

    unmount();

    expect(panel.style.left).toBe('12px');
    expect(panel.style.top).toBe('4px');
  });
});