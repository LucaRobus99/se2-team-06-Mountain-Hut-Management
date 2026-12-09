// Discover only files that actually exist, including renamed JPEG/WebP assets.
const photoAssets = import.meta.glob('../assets/slot-photos/*.{jpg,jpeg,webp,png}', {
  eager: true, query: '?url', import: 'default',
});
const photos = Object.fromEntries(Object.entries(photoAssets).map(([path, url]) => [path.split('/').pop(), url]));
function gallery(meal, preferred) {
  const remaining = Object.keys(photos)
    .filter(name => name.startsWith(`${meal}-`))
    .sort((a, b) => a.localeCompare(b));
  return [...new Set([...preferred, ...remaining].map(name => photos[name]).filter(Boolean))];
}
const SLOT_PHOTOS_BY_MEAL = {
  breakfast: gallery('breakfast', ['cake_coffee_terrace.jpg', 'breakfast_cappuccino.jpg']),
  lunch: gallery('lunch', ['lunch-01-polenta.webp', 'lunch-04.jpg', 'soup_view.jpg']),
  aperitivo: gallery('aperitivo', ['charcuterie_board.jpg', 'aperitif_spritz.jpg']),
  dinner: gallery('dinner', ['dinner-01.jpg', 'dinner-03-ravioli.webp', 'dinner-06-salmon.webp', 'dinner_sunset.webp']),
};
const fallbackPhotos = Object.values(SLOT_PHOTOS_BY_MEAL).flat();

export function photoForSlot(slot, index = 0) {
  const mealPhotos = SLOT_PHOTOS_BY_MEAL[slot?.meal];
  const available = mealPhotos?.length ? mealPhotos : fallbackPhotos;
  return available.length ? available[index % available.length] : undefined;
}

/** Display table OPTIONS for this party size, never the hut's total seating capacity.
 * An eligible multi-table arrangement is still bookable even when no single table fits.
 */
export function getTableAvailability(slot, partySize, staff = false) {
  if (!Array.isArray(slot.tables)) {
    return { label: staff ? 'Available for this group' : 'Available for your group', tone: null };
  }
  const wanted = Number(partySize);
  if (slot.tables.reduce((total, table) => total + Number(table.freeSeats || 0), 0) < wanted) {
    return { label: 'No tables available', tone: 'red' };
  }
  const singles = slot.tables.filter(table => Number(table.freeSeats) >= wanted).length;
  if (singles === 1) return { label: '1 table available', tone: 'yellow' };
  if (singles === 2) return { label: '2 tables available', tone: 'yellow' };
  if (singles >= 3) return { label: `${singles} tables available`, tone: 'green' };
  return { label: 'Multiple-table seating available', tone: 'orange' };
}

export default function AvailabilitySlotCard({ slot, index, partySize, selected, disabled, onClick, availabilityText, unavailableReason = '', staff = false }) {
  const { label, tone } = getTableAvailability(slot, partySize, staff);
  const image = photoForSlot(slot, index);
  return (
    <button
      type="button"
      className={`eh-slot-tile ${selected ? 'eh-slot-tile--selected' : ''} ${unavailableReason ? 'eh-slot-tile--unavailable' : ''}`}
      aria-pressed={selected}
      disabled={disabled || Boolean(unavailableReason)}
      onClick={onClick}
    >
      {image && <img src={image} alt="" loading="lazy" />}
      <span className="eh-slot-tile-body">
        <span className="eh-slot-tile-info">
          <span className="eh-slot-tile-kicker">Time slot</span>
          <strong>{slot.startTime}</strong>
          <span className="eh-slot-availability">
            {!availabilityText && !unavailableReason && tone && <span className={`eh-status-dot eh-status-dot--${tone}`} aria-hidden="true" />}
            {unavailableReason || (availabilityText ?? label)}
          </span>
        </span>
        {selected ? <svg className="eh-slot-selected-mark" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="currentColor"/><path d="m6.5 12 3.5 3.5 7.5-7.5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
          : <svg className="eh-slot-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m9 5 7 7-7 7" /></svg>}
      </span>
    </button>
  );
}
