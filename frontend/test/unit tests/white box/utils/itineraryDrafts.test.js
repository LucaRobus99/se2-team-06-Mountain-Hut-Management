import { describe, it, expect } from 'vitest';
import { switchItinerary, itineraryChanged } from '../../../../src/utils/itineraryDrafts.js';
import { emptyHike, hikePayload } from '../../../../src/utils/hikeValidation.js';

const item = { id: 1, destination: 'Summit', routeDescription: 'Via lake', passages: [{ name: 'Lake' }, { name: 'Ridge' }] };
describe('predefined hike drafts', () => {
  it('copies route fields, preserving manually entered timing and departure', () => {
    const draft = { ...emptyHike(), departureLocation: 'Hut', departureDate: '2027-01-01', departureTime: '09:00', returnDate: '2027-01-01', returnTime: '17:00' };
    const selected = switchItinerary(draft, null, item, new Map());
    expect(selected).toMatchObject({ ...draft, destination: 'Summit', routeDescription: 'Via lake', passages: [{ name: 'Lake' }, { name: 'Ridge' }] });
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
    expect(again.passages.map(p => p.name)).toEqual(['Ridge', 'Lake']);
    expect(again.departureDate).toBe('');
  });
  it('supports empty passages and does not reset a selected route', () => {
    const drafts = new Map();
    const empty = { ...item, passages: [] };
    const selected = switchItinerary(emptyHike(), null, empty, drafts);
    expect(selected.passages).toEqual([]);
    expect(switchItinerary(selected, 1, empty, drafts)).toBe(selected);
  });
});

describe('catalogue departure and duration context', () => {
  it('prefills a known departure while preserving timing and restores custom departure', () => {
    const drafts = new Map();
    const custom = { ...emptyHike(), departureLocation: 'My hut', departureTime: '09:00' };
    const template = { ...item, departureLocation: 'Pian del Re' };
    const selected = switchItinerary(custom, null, template, drafts);
    expect(selected.departureLocation).toBe('Pian del Re');
    expect(selected.departureTime).toBe('09:00');
    expect(itineraryChanged(selected, template)).toBe(false);
    expect(itineraryChanged({ ...selected, departureTime: '10:00' }, template)).toBe(false);
    expect(itineraryChanged({ ...selected, departureLocation: 'Other hut' }, template)).toBe(true);
    expect(itineraryChanged({ ...selected, passages: [...selected.passages].reverse() }, template)).toBe(true);
    expect(switchItinerary(selected, template.id, null, drafts)).toEqual(custom);
  });
});

