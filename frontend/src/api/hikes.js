/** MH-20 uses the authenticated session cookie, never a client-supplied owner. */
async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(path, { credentials: 'include', ...options });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Cannot connect to the hut server. Please try again.');
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(body?.error?.message || 'The hike request could not be completed.');
    error.status = response.status;
    error.code = body?.error?.code;
    error.details = Array.isArray(body?.error?.details) ? body.error.details : [];
    throw error;
  }
  if (body === null) throw new Error('The server returned an invalid response.');
  return body;
}
export function registerHike(input) {
  return request('/api/hikes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
}
export async function listHikes(signal) {
  const body = await request('/api/hikes', { signal });
  if (!Array.isArray(body)) throw new Error('Invalid hike list received.');
  return body;
}

export function getHike(id, signal) {
  return request(`/api/hikes/${encodeURIComponent(id)}`, { signal });
}
