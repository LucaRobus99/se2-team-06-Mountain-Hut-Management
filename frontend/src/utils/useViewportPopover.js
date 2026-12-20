import { useLayoutEffect } from 'react';

// Keep anchored controls inside the visible viewport and any scrolling drawer/modal.
// Measure physical CSS pixels, then convert to the element's local (zoomed) units.
export function fitViewportPopover(anchor, panel, preferred = 'auto') {
  if (!anchor || !panel) return;
  const anchorRect = anchor.getBoundingClientRect();
  if (!anchorRect.width || !panel.offsetWidth) return; // Hidden element / jsdom.
  const originalRect = panel.getBoundingClientRect();
  const scale = originalRect.width / panel.offsetWidth || 1;
  const viewport = window.visualViewport;
  const viewportLeft = viewport?.offsetLeft || 0;
  const viewportTop = viewport?.offsetTop || 0;
  const viewportWidth = Math.min(window.innerWidth, document.documentElement.clientWidth || window.innerWidth, viewport?.width || window.innerWidth);
  const bounds = {
    left: viewportLeft + 8,
    top: viewportTop + 8,
    right: viewportLeft + viewportWidth - 8,
    bottom: viewportTop + (viewport?.height || window.innerHeight) - 8,
  };
  // The public sticky navbar can cover a calendar opened above its trigger.
  // Reserve its visible area, but not when a dialog/drawer is on top of it.
  if (!anchor.closest('.modal, .offcanvas, [role="dialog"]')) {
    const shell = anchor.closest('.app-shell, .staff-shell');
    const header = shell?.querySelector('.eh-navbar, .staff-topbar');
    if (header && /sticky|fixed/.test(getComputedStyle(header).position)) {
      const headerRect = header.getBoundingClientRect();
      if (headerRect.top <= bounds.top && headerRect.bottom > bounds.top &&
          headerRect.right > bounds.left && headerRect.left < bounds.right) {
        bounds.top = Math.min(bounds.bottom, headerRect.bottom + 8);
      }
    }
  }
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
  const availableHeight = Math.max(0, bounds.bottom - bounds.top);
  const below = Math.min(availableHeight, Math.max(0, bounds.bottom - anchorRect.bottom - gap));
  const above = Math.min(availableHeight, Math.max(0, anchorRect.top - bounds.top - gap));
  const desired = panel.getBoundingClientRect().height;
  const placeAbove = preferred === 'above' ? above >= desired || above >= below : below < desired && above > below;
  const room = placeAbove ? above : below;
  // At high zoom a trigger may leave almost no room on either side. Use the
  // whole visible area in that case, even if the panel overlaps the trigger.
  const overlap = room < Math.min(desired, 160 * scale) && availableHeight > room;
  const usableRoom = overlap ? availableHeight : room;
  // Respect the original component's own max-height (e.g. the staff select).
  const originalMaxHeight = Number.parseFloat(getComputedStyle(panel).maxHeight);
  const maxHeight = Math.max(0, Math.min(Number.isFinite(originalMaxHeight) ? originalMaxHeight : Infinity, usableRoom / scale));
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
  const placed = panel.getBoundingClientRect();
  if (overlap || placed.top < bounds.top - 1 || placed.bottom > bounds.bottom + 1) {
    panel.style.top = '0px';
    panel.style.bottom = 'auto';
    const current = panel.getBoundingClientRect();
    const desiredTop = Math.max(bounds.top, Math.min(anchorRect.bottom + gap, bounds.bottom - current.height));
    panel.style.top = `${(desiredTop - current.top) / scale}px`;
  }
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
    window.visualViewport?.addEventListener('resize', schedule);
    window.visualViewport?.addEventListener('scroll', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule, true);
      window.visualViewport?.removeEventListener('resize', schedule);
      window.visualViewport?.removeEventListener('scroll', schedule);
      Object.assign(panel.style, initial);
    };
  }, [open, anchorRef, panelRef, preferred]);
}
