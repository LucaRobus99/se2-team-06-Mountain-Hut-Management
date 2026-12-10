import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AlpineDatePicker, MEAL_OPTIONS } from '../components/AlpineBookingFields.jsx';
import MenuContent from '../components/MenuContent.jsx';
import { getPublicMenus } from '../api/menus.js';
import { groupPublicMenus } from '../utils/publicMenus.js';
import menuBackground from '../assets/edelweiss-menu-banner-food.webp';
import '../styles/staff-menus.css';
import '../styles/public-menus.css';

const icons = {
  breakfast: 'M4 8h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V8Zm13 1h2a3 3 0 0 1 0 6h-2M3 22h17M8 3v2m5-2v2',
  lunch: 'M4 3v8m4-8v8M4 11h4m-2 0v10M18 3c-4 3-5 7-5 10h5V3Zm0 10v8',
  aperitivo: 'M8 3h8l2 7a6 6 0 0 1-12 0l2-7Zm4 13v5m-4 0h8M7 9h10',
  dinner: 'M20 15a9 9 0 1 1-11-11 9 9 0 0 0 11 11Z',
};
function MealIcon({ meal }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={icons[meal]}/></svg>;
}
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const timeLabel = slot => `${slot.startTime.slice(0, 5)} – ${slot.endTime.slice(0, 5)}`;

export default function MenuPage() {
  const [params, setParams] = useSearchParams();
  const rawDate = params.get('date');
  const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate || '') && !Number.isNaN(Date.parse(rawDate)) && new Date(rawDate).toISOString().slice(0, 10) === rawDate ? rawDate : today();
  const meal = MEAL_OPTIONS.some(m => m.value === params.get('meal')) ? params.get('meal') : 'lunch';
  const slotId = params.get('slot');
  const guests = params.get('guests');
  const [menuChoice, setMenuChoice] = useState(null);
  const updateSelection = (nextDate, nextMeal, nextSlot = null) => {
    const next = new URLSearchParams({ date: nextDate, meal: nextMeal });
    if (guests && /^\d+$/.test(guests) && Number.isSafeInteger(Number(guests)) && Number(guests) > 0) next.set('guests', guests);
    if (nextSlot) next.set('slot', nextSlot);
    if (nextDate !== date || nextMeal !== meal) setResult(null);
    setMenuChoice(null);
    setParams(next, { replace: true });
  };
  const [retry, setRetry] = useState(0);
  const [result, setResult] = useState(null);
  const requestKey = `${date}/${meal}/${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    getPublicMenus({ date, meal, signal: controller.signal }).then(slots => {
      if (!controller.signal.aborted) setResult({ key: requestKey, slots });
    }).catch(error => {
      if (!controller.signal.aborted) setResult({ key: requestKey, error: error?.message || 'Unable to load menus.' });
    });
    return () => controller.abort();
  }, [date, meal, requestKey]);
  const current = result?.key === requestKey ? result : null;
  const slots = current?.slots || [];
  const visibleSlots = slots.filter(s => String(s.slotId) === slotId);
  const groups = groupPublicMenus(visibleSlots);
  const selected = groups.length === 1 ? groups[0] : groups.find(m => menuChoice?.slotId === slotId && menuChoice?.requestKey === requestKey && m.key === menuChoice?.key);
  const emptySlots = visibleSlots.filter(s => !s.menus.length);
  const mealLabel = MEAL_OPTIONS.find(m => m.value === meal).label;
  const reset = () => updateSelection(date, meal);
  const historical = date < today();
  const availabilityParams = new URLSearchParams({ date: historical ? today() : date, meal });
  if (guests && /^\d+$/.test(guests) && Number.isSafeInteger(Number(guests)) && Number(guests) > 0) availabilityParams.set('guests', guests);
  if (!historical && visibleSlots.length) availabilityParams.set('slot', slotId);
  const availability = `/availability?${availabilityParams}`;
  return (
    <div className="eh-editorial-page eh-menu-page">
      <section className="eh-page-banner eh-menu-banner eh-public-menu-banner" style={{ backgroundImage: `url(${menuBackground})` }}>
        <div className="eh-wide-wrap eh-banner-content">
          <p className="eh-page-eyebrow">Food &amp; drinks</p><h1>Our menu.</h1><p>Discover what is being served during your visit to Edelweiss Hut.</p>
        </div>
      </section>
      <div className="eh-wide-wrap pm-body">
        <section className="pm-filters eh-availability-search" aria-label="Menu filters">
          <div className="pm-date"><label htmlFor="menu-date">Choose your visit date</label><AlpineDatePicker id="menu-date" value={date} onChange={value => { if (value !== date) updateSelection(value, meal); }}/></div>
          <div className="pm-meals" role="group" aria-label="Meal">{MEAL_OPTIONS.map(m => <button type="button" key={m.value} aria-pressed={meal === m.value} onClick={() => { if (m.value !== meal) updateSelection(date, m.value); }}><MealIcon meal={m.value}/>{m.label}</button>)}</div>

        </section>
        <section className="pm-results" aria-busy={!current} aria-label="Published menus">
          {!current ? <div className="pm-state" role="status">Loading menus…</div> : current.error ? <div className="pm-state pm-error" role="alert"><h3>Unable to load menus</h3><p>{current.error}</p><button className="eh-button eh-button--outline" onClick={() => { setRetry(v => v + 1); }}>Try again</button></div> : !slots.length ? <div className="pm-state"><h3>No services scheduled</h3><p>No services are scheduled for this date and meal. Try another date or meal.</p></div> : <>
            <div className="pm-service-heading"><h2>Service times</h2>{slotId !== null && <button type="button" className="pm-all-slots" onClick={reset}>Close service</button>}</div>
            <div className="eh-slot-cards pm-service-cards" role="group" aria-label="Service time">
              {slots.map(s => <button type="button" key={s.slotId} className={`eh-slot-tile ${slotId === String(s.slotId) ? 'eh-slot-tile--selected' : ''}`} aria-pressed={slotId === String(s.slotId)} aria-expanded={slotId === String(s.slotId)} onClick={() => updateSelection(date, meal, slotId === String(s.slotId) ? null : String(s.slotId))}>
                <span className="eh-slot-tile-body"><span className="eh-slot-tile-info"><span className="eh-slot-tile-kicker">{mealLabel}</span><strong>{timeLabel(s)}</strong><span className="pm-menu-count">{s.menus.length === 1 ? s.menus[0].name : s.menus.length > 1 ? `${s.menus.length} menus` : 'Menu coming soon'}</span></span><svg className="eh-slot-arrow pm-service-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></span>
              </button>)}
            </div>
            {groups.length > 1 && <div className="pm-options" role="group" aria-label="Choose a menu">{groups.map(m => <button type="button" key={m.key} aria-pressed={selected?.key === m.key} aria-expanded={selected?.key === m.key} onClick={() => setMenuChoice(old => old?.key === m.key ? null : { key: m.key, slotId, requestKey })}><MealIcon meal={meal}/><span><strong>{m.name}</strong><small>{m.times.join(' · ')}</small></span><svg className="pm-menu-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>)}</div>}
            {selected && <div className="pm-paper-frame"><article className="pm-paper"><svg className="pm-mark" viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 25 12 5l5 10 5-7 8 17H2Z"/></svg><p className="eh-page-eyebrow">{mealLabel} at Edelweiss</p><h2>{selected.name}</h2><hr/><MenuContent content={selected.content}/></article></div>}
            {slotId && !visibleSlots.length && <div className="pm-state" role="status"><p>The selected service is no longer listed. Choose another service time.</p></div>}
            {emptySlots.length > 0 && <div className="pm-state"><h3>Menu coming soon</h3><p>No menu has been published for {emptySlots.map(timeLabel).join(', ')}.</p></div>}
          </>}
        </section>
        <aside className="pm-cta"><div><p className="eh-page-eyebrow">Your next alpine stop</p><h2>Join us at the table.</h2><p>{date < today() ? "Explore upcoming services and plan your next visit." : "Find a service and plan your visit to the hut."}</p></div><Link to={availability} className="eh-button eh-button--green">{historical ? "Check upcoming availability" : "Check availability"} <span aria-hidden="true">↗</span></Link></aside>
      </div>
    </div>
  );
}
