import { useLayoutEffect } from 'react';

// Keep anchored controls inside the visible viewport and any scrolling drawer/modal.
// Measure physical CSS pixels, then convert to the element's local (zoomed) units.
export function fitViewportPopover(anchor, panel, preferred = 'auto') {
  if (!anchor || !panel) return;
  const anchorRect = anchor.getBoundingClientRect();
  if (!anchorRect.width || !panel.offsetWidth) return; // Hidden element / jsdom.
  const originalRect = panel.getBoundingClientRect();
  const scale = originalRect.width / panel.offsetWidth || 1;
  const bounds = { left: 8, top: 8, right: Math.min(window.innerWidth, document.documentElement.getBoundingClientRect().right || window.innerWidth) - 8, bottom: window.innerHeight - 8 };
  for (let parent = panel.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const style = getComputedStyle(parent);
    const rect = parent.getBoundingClientRect();
    if (/auto|scroll|hidden|clip/.test(style.overflowX)) {
      bounds.left = Math.max(bounds.left, rect.left + 4);
      bounds.right = Math.min(bounds.right, rect.right - 4);
    }
    if (/auto|scroll|hidden|clip/.test(style.overflowY)) {
      bounds.top = Math.max(bounds.top, rect.top + 4);
      bounds.bottom = Math.min(bounds.bottom, rect.bottom - 4);
    }
  }
  const gap = 7 * scale;
  const below = Math.max(0, bounds.bottom - anchorRect.bottom - gap);
  const above = Math.max(0, anchorRect.top - bounds.top - gap);
  const desired = panel.getBoundingClientRect().height;
  const placeAbove = preferred === 'above' ? above >= desired || above >= below : below < desired && above > below;
  const room = placeAbove ? above : below;
  // Respect the original component's own max-height (e.g. the staff select).
  const originalMaxHeight = Number.parseFloat(getComputedStyle(panel).maxHeight);
  const maxHeight = Math.max(0, Math.min(Number.isFinite(originalMaxHeight) ? originalMaxHeight : Infinity, room / scale));
  const maxWidth = Math.max(0, (bounds.right - bounds.left) / scale);
  panel.style.maxWidth = `${maxWidth}px`;
  // A staff select normally stretches between left/right insets. Keep its width
  // when those insets are replaced by the measured horizontal position.
  panel.style.width = `${Math.min(originalRect.width / scale, maxWidth)}px`;
  if (Number.parseFloat(getComputedStyle(panel).minWidth) > maxWidth || panel.getBoundingClientRect().width > bounds.right - bounds.left) panel.style.minWidth = '0';
  panel.style.maxHeight = `${maxHeight}px`;
  panel.style.overflowY = 'auto';
  panel.style.overscrollBehavior = 'contain';
  panel.style.left = '0';
  panel.style.right = 'auto';
  const rect = panel.getBoundingClientRect();
  const desiredLeft = Math.max(bounds.left, Math.min(rect.left, bounds.right - rect.width));
  panel.style.left = `${(desiredLeft - rect.left) / scale}px`;
  panel.style.top = placeAbove ? 'auto' : 'calc(100% + 7px)';
  panel.style.bottom = placeAbove ? 'calc(100% + 7px)' : 'auto';
}

export default function useViewportPopover(open, anchorRef, panelRef, preferred = 'auto') {
  useLayoutEffect(() => {
    if (!open || !panelRef.current) return;
    const panel = panelRef.current;
    const properties = ['width', 'maxWidth', 'minWidth', 'maxHeight', 'overflowY', 'overscrollBehavior', 'left', 'right', 'top', 'bottom'];
    const initial = Object.fromEntries(properties.map(key => [key, panel.style[key]]));
    let frame = 0;
    const position = () => {
      Object.assign(panel.style, initial);
      fitViewportPopover(anchorRef.current, panel, preferred);
    };
    const schedule = event => {
      if (event?.target instanceof Node && panel.contains(event.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(position);
    };
    position();
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      Object.assign(panel.style, initial);
    };
  }, [open, anchorRef, panelRef, preferred]);
}
