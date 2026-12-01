import { describe, expect, it } from 'vitest';
import { groupPublicMenus } from '../../../src/utils/publicMenus.js';
const slot = (startTime, endTime, menus) => ({ startTime, endTime, menus });
const menu = (content, id = 1) => ({ id, sourceMenuId: 7, name: 'Alpine', content });
describe('public menu grouping', () => {
  it('groups identical copies and preserves their service times', () => {
    const groups = groupPublicMenus([slot('12:00','13:00',[menu('A')]),slot('13:00','14:00',[menu('A',2)])]);
    expect(groups).toHaveLength(1);
    expect(groups[0].times).toEqual(['12:00 – 13:00','13:00 – 14:00']);
  });
  it('keeps variants separate even with the same template', () => {
    expect(groupPublicMenus([slot('12:00','13:00',[menu('A'),menu('B',2)])])).toHaveLength(2);
  });
  it('does not invent menus for unassigned services', () => {
    expect(groupPublicMenus([slot('12:00','13:00',[])])).toEqual([]);
  });
});
