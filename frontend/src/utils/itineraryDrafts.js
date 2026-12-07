import { HUT_NAME } from './hikeValidation.js';

function routeFields(draft) {
  return { destination: draft.destination, routeDescription: draft.routeDescription, passages: draft.passages.map(point => ({ ...point })) };
}

function defaults(item) {
  return {
    destination: item?.destination ?? '',
    routeDescription: item?.routeDescription ?? '',
    passages: (item?.passages ?? []).map((point, index) => ({ key: `catalogue-${item.id}-${index}`, name: point.name })),
  };
}

/** Keep separate geographic drafts; timing is always user-owned. */
export function switchItinerary(draft, currentId, item, drafts) {
  const nextId = item?.id ?? null;
  if (nextId === currentId) return draft;
  drafts.set(currentId, routeFields(draft));
  const next = drafts.get(nextId) ?? defaults(item);
  return { ...draft, ...routeFields(next), departureLocation: HUT_NAME };
}

export function itineraryChanged(draft, item) {
  if (!item) return false;
  const original = defaults(item);
  const fields = value => [value.destination, value.routeDescription, value.passages.map(p => p.name)];
  return JSON.stringify(fields(draft)) !== JSON.stringify(fields(original));
}
