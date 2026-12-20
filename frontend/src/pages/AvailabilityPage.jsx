import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-bootstrap';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router';
import { useAuth } from '../auth/AuthContext.jsx';
import { savePendingBooking, clearPendingBooking } from '../utils/pendingBooking.js';
import { getAvailableSlots, getSlotSeating, checkSlotBooking, getMyBookings } from '../api/booking.js';
import { AlpineDatePicker, AlpineMealSelect, MEAL_OPTIONS } from '../components/AlpineBookingFields.jsx';
import AvailabilitySlotCard from '../components/AvailabilitySlotCard.jsx';
import SlotMenuButton from '../components/SlotMenuButton.jsx';
import SlotAvailabilityState from '../components/SlotAvailabilityState.jsx';
import SplitSeatingModal from '../components/SplitSeatingModal.jsx';
import landscape from '../assets/edelweiss-booking-banner.png';

function todayInHut() {
  const date = new Date();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function validSearch({ date, meal, partySize }) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '') && MEAL_OPTIONS.some(item => item.value === meal)
    && /^\d+$/.test(String(partySize)) && Number.isSafeInteger(Number(partySize)) && Number(partySize) > 0;
}
function formatDate(iso) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return iso || '';
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'full', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
}

export default function AvailabilityPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const searchOrigin = useId();
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const [date, setDate] = useState(searchParams.get('date') || todayInHut());
  const [meal, setMeal] = useState(searchParams.get('meal') || 'lunch');
  const [partySize, setPartySize] = useState(searchParams.get('guests') || '2');
  const [result, setResult] = useState(null);
  const [bookedCheck, setBookedCheck] = useState(null);
  const [selectedSlotId, setSelectedSlotId] = useState(null);
  const [seating, setSeating] = useState(null);
  const [pendingSplit, setPendingSplit] = useState(null);
  const [error, setError] = useState('');
  const [bookingNotice, setBookingNotice] = useState(location.state?.bookingNotice || '');
  const [bookingNoticeType, setBookingNoticeType] = useState(location.state?.bookingNoticeType || 'info');
  const [slotNotice, setSlotNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSeating, setCheckingSeating] = useState(false);
  const searchRequest = useRef(0);
  const selectionRequest = useRef(0);
  const liveTimer = useRef(null);
  const editVersion = useRef(0);
  const routeQuery = useRef(searchParams.toString());
  const pendingSearchNavigation = useRef(false);
  const resultsRef = useRef(null);
  const [reservedHeight, setReservedHeight] = useState(0);
  const searchReady = useMemo(() => validSearch({ date, meal, partySize }), [date, meal, partySize]);

  // Check known duplicate reservations in one owner-only read, before a
  // slot is clicked. The per-slot check remains the authoritative preflight.
  const currentBookedCheck = bookedCheck?.result === result && bookedCheck?.userId === user?.id ? bookedCheck : null;
  const checkingBookings = Boolean(result?.slots?.length && user?.role === 'hiker' && (!currentBookedCheck || currentBookedCheck.loading));
  const bookedIds = user?.role === 'hiker' ? currentBookedCheck?.ids : null;
  useEffect(() => {
    if (!result?.slots?.length || user?.role !== 'hiker') return;
    let active = true;
    const userId = user.id;
    setBookedCheck({ result, userId, loading: true, ids: new Set(), error: '' });
    getMyBookings().then(bookings => {
      if (!active) return;
      const ids = new Set(bookings.filter(b => b.status === 'confirmed' && b.slot?.id != null).map(b => String(b.slot.id)));
      setBookedCheck({ result, userId, loading: false, ids, error: '' });
    }).catch(() => {
      if (active) setBookedCheck({ result, userId, loading: false, ids: new Set(), error: 'Could not pre-check your existing bookings. We will check the selected time before booking.' });
    });
    return () => { active = false; };
  }, [result, user?.id, user?.role]);

  function resetSelection() { selectionRequest.current += 1; setSelectedSlotId(null); setSeating(null); setPendingSplit(null); setCheckingSeating(false); }
  function preserveResultsSpace() {
    if (resultsRef.current) setReservedHeight(resultsRef.current.offsetHeight);
  }
  function navigateForSearch(values, replace = false) {
    const params = new URLSearchParams({ date: values.date, meal: values.meal, guests: values.partySize });
    if (params.toString() === routeQuery.current && !pendingSearchNavigation.current) {
      return performSearch(values);
    }
    pendingSearchNavigation.current = true;
    setSearchParams(params, {
      replace,
      state: { availabilitySearch: { origin: searchOrigin, version: editVersion.current } },
    });
  }
  function onFieldChange(setter, value) {
    editVersion.current += 1;
    preserveResultsSpace();
    setter(value);
    resetSelection();
    searchRequest.current += 1; // Ignore responses for an earlier form selection.
    setLoading(false);
    setBookedCheck(null);
    setResult(null); // Never show stale availability for a new party/date/meal.
    setError('');
    setBookingNotice('');
    setSlotNotice('');
    clearTimeout(liveTimer.current);
    const next = { date: setter === setDate ? value : date, meal: setter === setMeal ? value : meal,
      partySize: setter === setPartySize ? value : partySize };
    if (validSearch(next)) {
      liveTimer.current = setTimeout(() => { void navigateForSearch(next, true); }, 220);
    } else { setReservedHeight(0); }
  }

  async function performSearch(values) {
    preserveResultsSpace();
    if (!validSearch(values)) return;
    const request = ++searchRequest.current;
    setLoading(true);
    setBookedCheck(null);
    setResult(null);
    setError('');
    setSlotNotice('');
    resetSelection();
    try {
      const data = await getAvailableSlots({ date: values.date, meal: values.meal, partySize: Number(values.partySize) });
      if (request === searchRequest.current) { setResult(data); setReservedHeight(0); }
    } catch (err) {
      if (request === searchRequest.current) {
        setError(err.message || 'Unable to check availability.');
        setResult(null);
        setReservedHeight(0);
      }
    } finally {
      if (request === searchRequest.current) setLoading(false);
    }
  }

  useEffect(() => {
    routeQuery.current = new URLSearchParams(location.search).toString();
    const ownSearch = navigationType !== 'POP' && location.state?.availabilitySearch?.origin === searchOrigin;
    // BrowserRouter may commit a debounced navigation after the user edits another
    // field. Never restore that older form or cancel the newer pending search.
    if (ownSearch && location.state.availabilitySearch.version !== editVersion.current) return;
    if (!ownSearch) editVersion.current += 1;
    pendingSearchNavigation.current = false;
    clearTimeout(liveTimer.current);
    // A new Availability search must never accidentally reuse an old draft.
    clearPendingBooking();
    const params = new URLSearchParams(location.search);
    const next = {
      date: params.get('date') || todayInHut(),
      meal: params.get('meal') || 'lunch',
      partySize: params.get('guests') || '2',
    };
    setDate(next.date);
    setMeal(next.meal);
    setPartySize(next.partySize);
    resetSelection();
    // Default searches also run automatically. Debounce only the initial
    // default search so edits or a manual search can cancel it.
    searchRequest.current += 1;
    setBookedCheck(null); setResult(null); setReservedHeight(0); setLoading(false); setError('');
    if (validSearch(next)) {
      if (params.has('date')) void performSearch(next);
      else liveTimer.current = setTimeout(() => { void performSearch(next); }, 220);
    }
    // Route query changes are the source of truth for prefilled searches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.search, location.key]);

  useEffect(() => () => { clearTimeout(liveTimer.current); searchRequest.current += 1; selectionRequest.current += 1; }, []);

  useEffect(() => {
    setBookingNotice(location.state?.bookingNotice || '');
    setBookingNoticeType(location.state?.bookingNoticeType || 'info');
  }, [location.key, location.state?.bookingNotice, location.state?.bookingNoticeType]);

  async function handleSubmit(event) {
    event.preventDefault();
    clearTimeout(liveTimer.current);
    if (!searchReady || loading || checkingSeating) return;
    await navigateForSearch({ date, meal, partySize });
  }

  async function handleSelectSlot(slot) {
    if (checkingSeating || loading || checkingBookings || bookedIds?.has(String(slot.id))) return;
    if (selectedSlotId === slot.id && seating) return;
    setError('');
    setBookingNotice('');
    setSlotNotice('');
    resetSelection();
    setCheckingSeating(true);
    const request = selectionRequest.current;
    try {
      // Warn on this page, before navigating to Review Booking or entering allergies.
      if (user?.role === 'hiker') {
        const alreadyBooked = await checkSlotBooking(slot.id);
        if (request !== selectionRequest.current) return;
        if (alreadyBooked) {
          setBookedCheck(current => current?.result === result ? { ...current, ids: new Set([...current.ids, String(slot.id)]) } : current);
          setSlotNotice('You already have a confirmed reservation for this time slot. Please choose a different time.');
          return;
        }
      }
      const data = await getSlotSeating({ slotId: slot.id, partySize: Number(partySize) });
      if (request !== selectionRequest.current) return;
      if (data.requiresConfirmation) {
        // Reuse the same on-page dialog shown in Book a table, never a browser alert.
        setPendingSplit({ slotId: slot.id, seating: data });
      } else {
        setSelectedSlotId(slot.id);
        setSeating(data);
      }
    } catch (err) {
      if (request === selectionRequest.current) {
        setSlotNotice('');
        setError(err.message || 'Unable to check seating.');
      }
    } finally { if (request === selectionRequest.current) setCheckingSeating(false); }
  }

  function acceptSplit() {
    if (!pendingSplit) return;
    setSelectedSlotId(pendingSplit.slotId);
    setSeating(pendingSplit.seating);
    setPendingSplit(null);
  }

  function handleContinue() {
    if (!result || selectedSlotId === null || !seating) return;
    const bookingDraft = { date, meal, partySize, result, selectedSlotId, seating };
    savePendingBooking(bookingDraft);
    if (user?.role === 'hiker') navigate('/book', { state: { bookingDraft } });
    else navigate('/login', { state: { from: '/book', bookingDraft, notice: 'To book a table, please log in or create an account. Your selection will be kept.' } });
  }

  const selectedSlot = result?.slots?.find(slot => slot.id === selectedSlotId);
  const requestedMenuSlot = result && result.date === searchParams.get('date') && result.meal === searchParams.get('meal') ? searchParams.get('slot') : null;
  const menuParams = new URLSearchParams({ date, meal, guests: partySize });
  if (selectedSlot) menuParams.set('slot', String(selectedSlot.id));
  else if (requestedMenuSlot) menuParams.set('slot', requestedMenuSlot);
  const menuUrl = `/menu?${menuParams}`;
  return (
    <div className="eh-editorial-page eh-availability-page">
      <section className="eh-page-banner eh-availability-banner" style={{ backgroundImage: `url(${landscape})` }}>
        <div className="eh-wide-wrap eh-banner-content">
          <p className="eh-page-eyebrow">Plan your visit</p>
          <h1>{user?.role === 'hiker' ? 'Book a table' : 'Check availability'}</h1>
          <p>{user?.role === 'hiker' ? 'Choose your perfect time at Edelweiss Hut.' : 'Find a table for your next mountain escape.'}</p>
        </div>
      </section>

      <div className="eh-wide-wrap eh-availability-body">
        <form className="eh-availability-search" onSubmit={handleSubmit}>
          <div className="eh-availability-field">
            <label htmlFor="availability-date">Date</label>
            <AlpineDatePicker id="availability-date" value={date} minDate={todayInHut()} onChange={value => onFieldChange(setDate, value)} required disabled={checkingSeating} />
          </div>
          <div className="eh-availability-field">
            <label htmlFor="availability-meal">Meal</label>
            <AlpineMealSelect id="availability-meal" value={meal} onChange={value => onFieldChange(setMeal, value)} required disabled={checkingSeating} />
          </div>
          <div className="eh-availability-field eh-availability-guests">
            <label htmlFor="availability-guests">Guests</label>
            <input id="availability-guests" type="number" min="1" step="1" value={partySize} onChange={event => onFieldChange(setPartySize, event.target.value)} required disabled={checkingSeating} />
          </div>
          <button type="submit" className="eh-button eh-button--green eh-availability-submit" disabled={!searchReady || loading || checkingSeating}>
            {loading ? 'Searching...' : 'Search'} <span aria-hidden="true">↗</span>
          </button>
        </form>

        {!searchReady && <p className="eh-search-message" role="status">Choose a date, a meal and a positive whole number of guests.</p>}
        {bookingNotice && <Alert variant={bookingNoticeType} role={bookingNoticeType === 'danger' ? 'alert' : 'status'}
          className={`eh-availability-error${bookingNoticeType === 'danger' ? ' eh-slot-duplicate-notice' : ''}`}>{bookingNotice}</Alert>}
        {error && <Alert variant="danger" role="alert" className="eh-availability-error">{error}</Alert>}
        <div style={!result && reservedHeight ? { minHeight: reservedHeight } : undefined}>
        {loading && <p className="eh-search-message" role="status">Looking for available times...</p>}

        {result ? (
          <section ref={resultsRef} className="eh-availability-results" aria-label="Available meal slots">
            <div className="eh-results-heading">
              <div><p className="eh-page-eyebrow">Your visit</p><h2>Available meal slots</h2></div>
              <p>{formatDate(result.date)} · {MEAL_OPTIONS.find(item => item.value === result.meal)?.label || result.meal} · {result.partySize} {result.partySize === 1 ? 'guest' : 'guests'}</p>
            </div>
            <div className="eh-meal-availability-context">
              <Link to={menuUrl} className="eh-meal-menu-link">See all service times &amp; menus <span aria-hidden="true">↗</span></Link>
              {requestedMenuSlot && !result.slots.some(slot => String(slot.id) === requestedMenuSlot) &&
                <p role="status">The service you viewed is not available for this search. You can choose another available time.</p>}
            </div>
            {result.slots.length === 0 ? (
              <SlotAvailabilityState empty />
            ) : (
              <div className="eh-slot-cards">
                {result.slots.map((slot, index) => (
                  <div className="eh-meal-slot-card" key={slot.id}>
                    <AvailabilitySlotCard slot={slot} index={index} partySize={result.partySize}
                      selected={selectedSlotId === slot.id} disabled={checkingSeating || checkingBookings}
                      unavailableReason={bookedIds?.has(String(slot.id)) ? 'Already booked by you' : ''}
                      onClick={() => handleSelectSlot(slot)} />
                    <div className="eh-meal-slot-footer">
                      <SlotMenuButton slotId={slot.id} contextLabel={slot.startTime} disabled={checkingSeating || Boolean(pendingSplit)} />
                    </div>
                  </div>
                ))}
              </div>
            )}
            {checkingBookings && <p className="eh-search-message" role="status">Checking your existing bookings…</p>}
            {user?.role === 'hiker' && currentBookedCheck?.error && <p className="eh-search-message" role="status">{currentBookedCheck.error}</p>}
            {checkingSeating && <p className="eh-search-message" role="status">Checking your reservation and seating...</p>}
            {slotNotice && <Alert variant="danger" role="alert" className="eh-slot-duplicate-notice">{slotNotice}</Alert>}
            {selectedSlot && seating && (
              <div className="eh-selection-summary">
                <div className="eh-selection-copy">
                  <p className="eh-page-eyebrow">Your selection</p>
                  <div className="eh-selection-main">
                    <h3>{selectedSlot.startTime}</h3>
                    <span className="eh-selection-seating">{seating.fit === 'single_table' ? 'Together at one table' : 'Seated across multiple tables'}</span>
                  </div>
                  <p className="eh-selection-meta">{formatDate(date)} <span aria-hidden="true">·</span> {partySize} {Number(partySize) === 1 ? 'guest' : 'guests'}</p>
                </div>
                {user?.role && user.role !== 'hiker' ? (
                  <p className="eh-selection-warning">Only Hikers can make online bookings.</p>
                ) : (
                  <button className="eh-button eh-button--green" type="button" onClick={handleContinue} disabled={checkingSeating}>Continue to booking <span aria-hidden="true">↗</span></button>
                )}
              </div>
            )}
          </section>
        ) : !loading && !error ? (
          <div className="eh-availability-prompt"><h2>{searchReady ? "Updating availability…" : "Choose your visit details"}</h2><p>Available times update automatically as you change your selection.</p></div>
        ) : null}
        </div>
      </div>
      <SplitSeatingModal
        show={Boolean(pendingSplit)}
        seating={pendingSplit?.seating}
        onCancel={() => setPendingSplit(null)}
        onContinue={acceptSplit}
      />
    </div>
  );
}
