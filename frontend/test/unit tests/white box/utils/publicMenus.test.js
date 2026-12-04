import { describe, it, expect } from 'vitest';
import { groupPublicMenus } from '../../../../src/utils/publicMenus.js';

describe('groupPublicMenus - White-Box Tests', () => {
  it('returns an empty array when slots or slot menus are empty', () => {
    expect(groupPublicMenus([])).toEqual([]);
    expect(
      groupPublicMenus([
        { startTime: '12:00:00', endTime: '14:00:00', menus: [] },
      ])
    ).toEqual([]);
  });

  it('groups identical menus across different slots and deduplicates identical time ranges', () => {
    const slots = [
      {
        startTime: '12:00:00',
        endTime: '13:30:00',
        menus: [{ name: 'Alpine Lunch', content: '<p>Polenta</p>' }],
      },
      {
        startTime: '12:00:30',
        endTime: '13:30:45',
        menus: [{ name: 'Alpine Lunch', content: '<p>Polenta</p>' }],
      },
      {
        startTime: '13:30',
        endTime: '15:00',
        menus: [{ name: 'Alpine Lunch', content: '<p>Polenta</p>' }],
      },
    ];

    const result = groupPublicMenus(slots);

    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      name: 'Alpine Lunch',
      content: '<p>Polenta</p>',
      times: ['12:00 – 13:30', '13:30 – 15:00'],
    });
    expect(typeof result[0].key).toBe('string');
  });

  it('keeps menus separate when content or name differs even on the same slot', () => {
    const slots = [
      {
        startTime: '18:30:00',
        endTime: '21:00:00',
        menus: [
          { name: 'Refuge Dinner', content: '<p>Canederli</p>' },
          { name: 'Refuge Dinner', content: '<p>Goulash</p>' },
          { name: 'Vegetarian Dinner', content: '<p>Canederli</p>' },
        ],
      },
    ];

    const result = groupPublicMenus(slots);

    expect(result).toHaveLength(3);
    expect(result.map((g) => ({ name: g.name, content: g.content, times: g.times }))).toEqual([
      { name: 'Refuge Dinner', content: '<p>Canederli</p>', times: ['18:30 – 21:00'] },
      { name: 'Refuge Dinner', content: '<p>Goulash</p>', times: ['18:30 – 21:00'] },
      { name: 'Vegetarian Dinner', content: '<p>Canederli</p>', times: ['18:30 – 21:00'] },
    ]);
  });
});