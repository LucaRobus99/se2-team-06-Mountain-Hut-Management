import { describe, it, expect } from 'vitest';
import { switchItinerary, itineraryChanged } from '../../../../src/utils/itineraryDrafts.js';
import { emptyHike, hikePayload } from '../../../../src/utils/hikeValidation.js';

const item = {
  id: 1,
  destination: 'Summit',
  routeDescription: 'Via lake',
  passages: [{ name: 'Lake' }, { name: 'Ridge' }],
};

describe('predefined hike drafts', () => {
  it('copies route fields, preserving manually entered timing and fixed departure', () => {
    const draft = {
      ...emptyHike(),
      departureLocation: 'Edelweiss Hut',
      departureDate: '2027-01-01',
      departureTime: '09:00',
      returnDate: '2027-01-01',
      returnTime: '17:00',
    };
    const selected = switchItinerary(draft, null, item, new Map());
    expect(selected).toMatchObject({
      ...draft,
      destination: 'Summit',
      routeDescription: 'Via lake',
      passages: [
        { key: 'catalogue-1-0', name: 'Lake' },
        { key: 'catalogue-1-1', name: 'Ridge' },
      ],
    });
    expect(hikePayload(selected).passagePoints).toEqual(['Lake', 'Ridge']);
    selected.passages[0].name = 'Changed';
    expect(item.passages[0].name).toBe('Lake');
  });

  it('restores custom and predefined edits independently without duplicate points', () => {
    const drafts = new Map();
    const custom = { ...emptyHike(), destination: 'Custom', passages: [{ name: 'Forest' }] };
    const selected = switchItinerary(custom, null, item, drafts);
    selected.passages.reverse();
    selected.destination = 'Edited summit';
    const restored = switchItinerary(selected, 1, null, drafts);
    expect(restored).toEqual(custom);
    const again = switchItinerary(restored, null, item, drafts);
    expect(again.destination).toBe('Edited summit');
    expect(again.passages.map((p) => p.name)).toEqual(['Ridge', 'Lake']);
    expect(again.departureDate).toBe('');
  });

  it('switches between multiple predefined hikes and preserves each draft independently', () => {
    const drafts = new Map();
    const base = { ...emptyHike(), departureLocation: 'Edelweiss Hut' };
    const first = switchItinerary(base, null, item, drafts);
    first.routeDescription = 'Custom desc for #1';

    const secondItem = {
      id: 2,
      destination: 'Glacier',
      routeDescription: 'Via moraine',
      passages: [{ name: 'Moraine' }],
    };
    const second = switchItinerary(first, item.id, secondItem, drafts);
    expect(second.destination).toBe('Glacier');
    expect(second.departureLocation).toBe('Edelweiss Hut');
    expect(second.passages).toEqual([{ key: 'catalogue-2-0', name: 'Moraine' }]);

    const backToFirst = switchItinerary(second, secondItem.id, item, drafts);
    expect(backToFirst.routeDescription).toBe('Custom desc for #1');
  });

  it('supports empty passages and does not reset a selected route', () => {
    const drafts = new Map();
    const empty = { ...item, passages: [] };
    const selected = switchItinerary(emptyHike(), null, empty, drafts);
    expect(selected.passages).toEqual([]);
    expect(switchItinerary(selected, 1, empty, drafts)).toBe(selected);
  });

  it('handles sparse catalogue items with missing destination, description, or passages', () => {
    const drafts = new Map();
    const sparse = { id: 7 };
    const selected = switchItinerary(emptyHike(), null, sparse, drafts);
    expect(selected.destination).toBe('');
    expect(selected.routeDescription).toBe('');
    expect(selected.passages).toEqual([]);
    expect(itineraryChanged(emptyHike(), sparse)).toBe(false);
  });
});

describe('catalogue departure and duration context', () => {
  it('keeps the fixed hut departure even when catalogue supplies another location', () => {
    const drafts = new Map();
    const custom = { ...emptyHike(), departureLocation: 'Edelweiss Hut', departureTime: '09:00' };
    const template = { ...item, departureLocation: 'Pian del Re' };
    const selected = switchItinerary(custom, null, template, drafts);
    expect(selected.departureLocation).toBe('Edelweiss Hut');
    expect(selected.departureTime).toBe('09:00');
    expect(itineraryChanged(selected, null)).toBe(false);
    expect(itineraryChanged(selected, undefined)).toBe(false);
    expect(itineraryChanged(selected, template)).toBe(false);
    expect(itineraryChanged({ ...selected, departureTime: '10:00' }, template)).toBe(false);
    expect(itineraryChanged({ ...selected, departureLocation: 'Other hut' }, template)).toBe(false);
    expect(itineraryChanged({ ...selected, destination: 'Changed peak' }, template)).toBe(true);
    expect(itineraryChanged({ ...selected, routeDescription: 'Changed path' }, template)).toBe(true);
    expect(
      itineraryChanged({ ...selected, passages: [...selected.passages].reverse() }, template)
    ).toBe(true);
    expect(switchItinerary(selected, template.id, null, drafts)).toEqual(custom);
  });
});