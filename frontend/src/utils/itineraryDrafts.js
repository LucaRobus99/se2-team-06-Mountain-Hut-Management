function routeFields(draft) {
  return { departureLocation: draft.departureLocation, destination: draft.destination, routeDescription: draft.routeDescription, passages: draft.passages.map(point => ({ ...point })) };
}

function defaults(item, departureLocation = '') {
  return {
    departureLocation: item?.departureLocation ?? departureLocation,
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
  const next = drafts.get(nextId) ?? defaults(item, draft.departureLocation);
  return { ...draft, ...routeFields(next) };
}

export function itineraryChanged(draft, item) {
  if (!item) return false;
  const original = defaults(item, draft.departureLocation);
  const fields = value => [value.departureLocation, value.destination, value.routeDescription, value.passages.map(p => p.name)];
  return JSON.stringify(fields(draft)) !== JSON.stringify(fields(original));
}
