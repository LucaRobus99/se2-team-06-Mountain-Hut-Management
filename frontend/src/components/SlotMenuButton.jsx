import { useEffect, useState } from 'react';
import { getPublicSlotMenu } from '../api/menus.js';
import { MenuDrawer, MenuPreviewContent } from './MenuDrawer.jsx';
import { mealLabel } from '../api/slots.js';
import '../styles/staff-menus.css';
import '../styles/meal-details.css';

function friendlyDate(date) {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}
const time = value => String(value || '').slice(0, 5);

function PublicSlotMenuDrawer({ slotId, onClose }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    getPublicSlotMenu(slotId, { signal: controller.signal }).then(slot => {
      if (!controller.signal.aborted) setResult({ attempt, slot });
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ attempt, error: true });
    });
    return () => controller.abort();
  }, [slotId, attempt]);
  const current = result?.attempt === attempt ? result : null;
  const slot = current?.slot;
  return <MenuDrawer title="Menu for this service" eyebrow="Food & drinks" onClose={onClose} publicMenu
    subtitle={slot && <><span>{friendlyDate(slot.date)}</span><span>{mealLabel(slot.meal)} · {time(slot.startTime)} – {time(slot.endTime)}</span></>}>
    {!current ? <div className="eh-meal-menu-state" role="status">Loading menu…</div>
      : current.error ? <div className="eh-meal-menu-state is-error" role="alert">
        <h3>We couldn't load the menu</h3><p>Please try again.</p>
        <button type="button" className="eh-button eh-button--outline" onClick={() => setAttempt(n => n + 1)}>Try again</button>
      </div> : !slot ? <div className="eh-meal-menu-state" role="status"><h3>Service unavailable</h3><p>This service is no longer available to view.</p></div>
      : <>
        {slot.menus.length ? slot.menus.map((menu, i) => <MenuPreviewContent key={menu.id ?? i} menu={{ ...menu, meal: slot.meal }} />)
          : <div className="eh-meal-menu-state" role="status"><h3>Menu coming soon</h3><p>No menu has been published for this service yet.</p></div>}
      </>}
  </MenuDrawer>;
}

// The trigger is independent of the slot selection / booking action.
// Mount a new drawer on each open to retrieve the latest published menu.
export default function SlotMenuButton({ slotId, label = 'View menu', disabled = false, contextLabel }) {
  const [open, setOpen] = useState(false);
  if (slotId == null) return null;
  return <>
    <button type="button" className="eh-meal-menu-link" disabled={disabled}
      aria-label={contextLabel ? `${label} for ${contextLabel}` : undefined}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 3v8m4-8v8M4 11h4m-2 0v10M18 3c-4 3-5 7-5 10h5V3Zm0 10v8" /></svg>
      <span>{label}</span><svg className="eh-meal-menu-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
    </button>
    {open && <PublicSlotMenuDrawer key={slotId} slotId={slotId} onClose={() => setOpen(false)} />}
  </>;
}
