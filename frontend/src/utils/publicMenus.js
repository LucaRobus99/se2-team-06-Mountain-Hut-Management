// Group identical published copies, never variants that merely share a template ID.
export function groupPublicMenus(slots) {
  const groups = new Map();
  for (const slot of slots) {
    for (const menu of slot.menus) {
      const key = JSON.stringify([menu.displayName || menu.name, menu.content]);
      if (!groups.has(key)) groups.set(key, { key, name: menu.displayName || menu.name, content: menu.content, times: [] });
      const time = `${slot.startTime.slice(0, 5)} – ${slot.endTime.slice(0, 5)}`;
      const group = groups.get(key);
      if (!group.times.includes(time)) group.times.push(time);
    }
  }
  return [...groups.values()];
}
