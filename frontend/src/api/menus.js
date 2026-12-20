export async function createMenu(input) {
  let response;
  try {
    response = await fetch('/api/menus', {
      method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error('Cannot connect to the hut server. Please try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'Unable to save the menu.');
    error.code = body?.error?.code;
    error.details = body?.error?.details || [];
    throw error;
  }
  return body;
}

export async function getPublicMenus({ date, meal, signal }) {
  const query = new URLSearchParams({ date, meal });
  const response = await fetch(`/api/availability/menus?${query}`, { signal, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body?.slots)) {
    throw new Error(body?.error?.message || 'Unable to load menus. Please try again.');
  }
  return body.slots;
}

/** Fetch the current copy assigned to this exact slot, even if it is full or past. */
export async function getPublicSlotMenu(slotId, { signal } = {}) {
  const response = await fetch(`/api/availability/${encodeURIComponent(slotId)}/menus`, { signal, cache: 'no-store' });
  const body = await response.json().catch(() => null);
  if (response.status === 404) return null;
  if (!response.ok || String(body?.slotId) !== String(slotId) || !Array.isArray(body?.menus) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(body?.date || '') || Number.isNaN(Date.parse(body.date)) ||
      !['breakfast', 'lunch', 'aperitivo', 'dinner'].includes(body.meal) ||
      typeof body.startTime !== 'string' || typeof body.endTime !== 'string' ||
      body.menus.some(menu => typeof menu?.name !== 'string' || typeof menu?.content !== 'string')) {
    throw new Error(body?.error?.message || 'Unable to load the menu. Please try again.');
  }
  return body;
}

async function staffMenuRequest(path, method = 'GET', input) {
  const response = await fetch(path, { method, credentials: 'include', ...(input === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) }) });
  if (response.status === 204) return null;
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'Unable to complete the menu request.');
    error.code = body?.error?.code;
    error.details = body?.error?.details || [];
    throw error;
  }
  return body;
}
export const listMenus = () => staffMenuRequest('/api/menus');
export const updateMenu = (id, input) => staffMenuRequest(`/api/menus/${id}`, 'PUT', input);
export const deleteMenu = id => staffMenuRequest(`/api/menus/${id}`, 'DELETE');
export const listSlotMenus = id => staffMenuRequest(`/api/slots/${id}/menus`);
export const addSlotMenu = (id, input) => staffMenuRequest(`/api/slots/${id}/menus`, 'POST', input);
export const updateSlotMenu = (id, menuId, input) => staffMenuRequest(`/api/slots/${id}/menus/${menuId}`, 'PUT', input);
export const deleteSlotMenu = (id, menuId) => staffMenuRequest(`/api/slots/${id}/menus/${menuId}`, 'DELETE');
