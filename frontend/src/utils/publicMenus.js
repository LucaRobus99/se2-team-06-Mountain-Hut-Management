// Show identical copies (same name and content) once, with all their times.
// Copies that differ in content stay separate even when they share a name.
export function groupPublicMenus(slots) {
  const groups = new Map();
  for (const slot of slots) {
    for (const menu of slot.menus) {
      const key = JSON.stringify([menu.name, menu.content]);
      if (!groups.has(key)) groups.set(key, { key, name: menu.name, content: menu.content, times: [] });
      const time = `${slot.startTime.slice(0, 5)} – ${slot.endTime.slice(0, 5)}`;
      const group = groups.get(key);
      if (!group.times.includes(time)) group.times.push(time);
    }
  }
  return [...groups.values()];
}
