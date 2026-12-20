import { useEffect, useMemo, useState } from 'react';
import { AlpineDatePicker, AlpineMealSelect } from './AlpineBookingFields.jsx';
import AvailabilitySlotCard from './AvailabilitySlotCard.jsx';
import SlotMenuButton from './SlotMenuButton.jsx';
import SlotAvailabilityState from './SlotAvailabilityState.jsx';
import PartyRequirementsFields from './PartyRequirementsFields.jsx';
import SplitSeatingModal from './SplitSeatingModal.jsx';
import ConfirmBookingChangesModal from './ConfirmBookingChangesModal.jsx';
import { getModificationSlots, updateBooking, bookingErrorMessage } from '../api/booking.js';
import { validatePartyRequirements } from '../utils/partyRequirements.js';
import { readableBookingDate, readableMeal } from '../utils/bookingList.js';
import { buildBookingChanges, canModifyBooking, originalSlotOption } from '../utils/editBooking.js';

function todayInHut() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

const timeLabel = slot => `${String(slot.startTime).slice(0, 5)}–${String(slot.endTime).slice(0, 5)}`;

export default function EditBookingForm({ booking, onCancel, onSaved }) {
  const [date, setDate] = useState(booking.slot.date);
  const [meal, setMeal] = useState(booking.slot.meal);
  const [guests, setGuests] = useState(String(booking.partySize));
  const [selectedSlotId, setSelectedSlotId] = useState(booking.slot.id);
  const [requirements, setRequirements] = useState(() => (booking.requirements || []).map((r, id) => ({ ...r, id: id + 1 })));
  const [available, setAvailable] = useState({ key: '', slots: [], loading: true, error: '' });
  const [saving, setSaving] = useState(false);
  // MH-06: the change is sent only after the hiker confirms it in a dialog.
  const [confirming, setConfirming] = useState(false);
  const [pendingSplit, setPendingSplit] = useState(null);
  const [acceptedSplit, setAcceptedSplit] = useState(null);
  const [saveError, setSaveError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const numberGuests = Number(guests);
  const validGuests = guests !== '' && Number.isSafeInteger(numberGuests) && numberGuests > 0;
  const queryKey = `${date}|${meal}|${guests}|${refresh}`;
  const canEdit = canModifyBooking(booking);

  // Use the owner's modification preview; ignore out-of-date responses.
  useEffect(() => {
    let active = true;
    setAvailable({ key: '', slots: [], loading: true, error: '' });
    if (!date || !meal || !validGuests) {
      setAvailable({ key: queryKey, slots: [], loading: false, error: 'Enter a valid date, meal and guest count.' });
      return () => { active = false; };
    }
    const timer = setTimeout(() => {
      getModificationSlots(booking.id, { date, meal, partySize: numberGuests }).then(result => {
        if (!active) return;
        setAvailable({ key: queryKey, slots: result.slots, loading: false, error: '' });
      }).catch(err => {
        if (active) setAvailable({ key: queryKey, slots: [], loading: false,
          error: bookingErrorMessage(err, { editing: true }) });
      });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [booking.id, date, meal, numberGuests, validGuests, queryKey]);

  const currentOption = originalSlotOption(booking, { date, meal });
  const freshResults = available.key === queryKey;
  const choices = useMemo(() => freshResults
    ? available.slots.map(slot => ({ ...slot, current: slot.id === booking.slot.id }))
    : [], [freshResults, available.slots, booking.slot.id]);

  const choiceIds = choices.map(slot => slot.id).join(',');
  useEffect(() => {
    if (!freshResults || available.loading || available.error) return;
    setSelectedSlotId(previous => {
      if (choices.some(slot => slot.id === previous)) return previous;
      return null;
    });
  }, [freshResults, available.loading, available.error, choiceIds]);

  function changeSearch(setter, value) {
    if ((setter === setDate && value === date) || (setter === setMeal && value === meal) ||
        (setter === setGuests && value === guests)) return;
    setter(value);
    setPendingSplit(null);
    setAcceptedSplit(null);
    setSaveError('');
    setSelectedSlotId(null);
  }

  const selectedOption = choices.find(slot => slot.id === selectedSlotId);
  const requirementsError = validatePartyRequirements(requirements);
  const changes = selectedOption && validGuests && !requirementsError
    ? buildBookingChanges(booking, { slotId: selectedOption.id, partySize: numberGuests, requirements }) : {};
  const hasChanges = Object.keys(changes).length > 0;
  const currentUnavailable = currentOption && !choices.some(slot => slot.current);
  const checking = available.loading || !freshResults;
  const slotSelectionError = !checking && !available.error && choices.length > 0 && !selectedOption && canEdit && !saving && !pendingSplit
    ? (currentUnavailable ? 'Your original time is unavailable for this selection. Choose another available slot.' : 'Select an available time slot.')
    : '';
  const canSave = canEdit && !saving && !checking && !available.error && Boolean(selectedOption) &&
    validGuests && !requirementsError && hasChanges;
  const splitKey = slot => `${queryKey}|${slot.id}`;

  function selectSlot(slot) {
    setSaveError('');
    if (selectedSlotId === slot.id && (slot.fit !== 'split' || acceptedSplit === splitKey(slot))) return;
    if (slot.fit === 'split') {
      setPendingSplit({ slot, saveAfterConfirm: false });
    } else {
      setSelectedSlotId(slot.id);
      setAcceptedSplit(null);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!canSave) return;
    if (selectedOption.fit === 'split' && acceptedSplit !== splitKey(selectedOption)) {
      setPendingSplit({ slot: selectedOption, saveAfterConfirm: true });
      return;
    }
    setConfirming(true);
  }

  async function persistChanges() {
    if (!canSave) return;
    setPendingSplit(null);
    setSaving(true);
    setSaveError('');
    try {
      const updated = await updateBooking(booking.id, {
        ...changes,
        ...(selectedOption.fit ? { expectedSeating: selectedOption.fit } : {}),
      });
      await onSaved(updated);
    } catch (err) {
      setConfirming(false);
      setSaveError(bookingErrorMessage(err, { editing: true }));
      // A concurrent change may invalidate our preview; refresh without losing the draft.
      if (err.status === 409) {
        setAcceptedSplit(null);
        setSelectedSlotId(null);
        setRefresh(value => value + 1);
      }
    } finally { setSaving(false); }
  }

  function acceptSplit() {
    if (!pendingSplit || checking) return;
    const { slot, saveAfterConfirm } = pendingSplit;
    setAcceptedSplit(splitKey(slot));
    setPendingSplit(null);
    if (saveAfterConfirm) setConfirming(true);
    else setSelectedSlotId(slot.id);
  }

  return (
    <form className="eh-edit-panel eh-edit-booking-form" onSubmit={save} aria-label="Change booking">
      <p className="eh-edit-eyebrow">BOOKING #{booking.id}</p>
      <div className="eh-edit-title-row"><h3>Change booking</h3><span className="eh-edit-status">Confirmed</span></div>
      <div className="eh-edit-current">
        <strong>Current booking</strong>
        <span>{readableBookingDate(booking.slot.date)} · {readableMeal(booking.slot.meal)} · {timeLabel(booking.slot)} · {booking.partySize} {booking.partySize === 1 ? 'guest' : 'guests'}</span>
      </div>

      <div className="eh-edit-fields eh-edit-search-fields">
        <div className="eh-edit-field"><label htmlFor="edit-date">Date</label>
          <AlpineDatePicker id="edit-date" value={date} minDate={todayInHut()} onChange={value => changeSearch(setDate, value)} required disabled={saving} />
        </div>
        <div className="eh-edit-field"><label htmlFor="edit-meal">Meal</label>
          <AlpineMealSelect id="edit-meal" value={meal} onChange={value => changeSearch(setMeal, value)} required disabled={saving} />
        </div>
        <div className="eh-edit-field"><label htmlFor="edit-guests">Guests</label>
          <input id="edit-guests" value={guests} type="number" min="1" step="1" onChange={event => changeSearch(setGuests, event.target.value)} disabled={saving} required
            aria-invalid={!validGuests || undefined} aria-describedby={!validGuests ? 'edit-guests-error' : undefined} />
          {!validGuests && <p id="edit-guests-error" className="eh-field-error" role="alert">Enter a positive whole number of guests.</p>}
        </div>
      </div>

      <section className="eh-edit-times" aria-label="Available meal slots">
        {validGuests && <SlotAvailabilityState checking={checking} error={available.error} empty={!choices.length}
          onRetry={date && meal && !saving ? () => setRefresh(value => value + 1) : undefined} />}
        {!checking && choices.length > 0 &&
          <div className="eh-slot-cards eh-edit-slot-cards">
            {choices.map((slot, index) => (
              <div className="eh-meal-slot-card" key={slot.id}>
                <AvailabilitySlotCard slot={slot} index={index} partySize={numberGuests}
                  selected={slot.id === selectedSlotId} disabled={saving}
                  onClick={() => selectSlot(slot)} />
                <div className="eh-meal-slot-footer"><SlotMenuButton slotId={slot.id} contextLabel={slot.startTime} disabled={saving || confirming || Boolean(pendingSplit)} /></div>
              </div>
            ))}
          </div>}
        {slotSelectionError && <p id="edit-slot-selection-error" className="eh-field-error eh-slot-selection-error" role="status">{slotSelectionError}</p>}
      </section>

      <PartyRequirementsFields requirements={requirements}
        onChange={next => { setSaveError(''); setRequirements(next); }}
        idPrefix="edit-diet" headingLevel={4} showErrors disabled={saving} />
      {!canEdit && <p role="alert" className="eh-edit-error">This booking can no longer be modified.</p>}
      {saveError && <p role="alert" className="eh-edit-error">{saveError}</p>}
      <div className="eh-edit-actions">
        {canEdit && !saving && !checking && !available.error && !requirementsError && selectedOption && !hasChanges &&
          <span className="eh-edit-no-changes" role="status">No changes to save yet.</span>}
        <button className="eh-edit-cancel" type="button" onClick={onCancel} disabled={saving}>Discard changes</button>
        <button className="eh-button eh-button--green" type="submit" disabled={!canSave} aria-describedby={slotSelectionError ? "edit-slot-selection-error" : undefined}>{saving ? 'Saving…' : 'Save changes'} <span aria-hidden="true">→</span></button>
      </div>
      <SplitSeatingModal show={Boolean(pendingSplit)} seating={pendingSplit?.slot}
        onCancel={() => setPendingSplit(null)} onContinue={acceptSplit} busy={saving} />
      <ConfirmBookingChangesModal show={confirming && Boolean(selectedOption)} booking={booking} busy={saving}
        next={selectedOption ? {
          slot: { date, meal: selectedOption.meal ?? meal, startTime: selectedOption.startTime, endTime: selectedOption.endTime },
          partySize: numberGuests,
          requirements,
          requirementsChanged: 'requirements' in changes,
          split: selectedOption.fit === 'split',
        } : null}
        onCancel={() => setConfirming(false)} onConfirm={() => void persistChanges()} />
    </form>
  );
}
