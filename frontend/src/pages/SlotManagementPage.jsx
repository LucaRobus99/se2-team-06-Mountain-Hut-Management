import { cloneElement, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Modal, Spinner } from 'react-bootstrap';
import { createStaffSlot, listStaffSlots, listSlotCatalog, createCatalogTable, deleteCatalogTable, mealLabel, todayInHut } from '../api/slots.js';
import { addSlotMenu } from '../api/menus.js';
import SlotConfirmModal from '../components/SlotConfirmModal.jsx';
import StaffDatePicker from '../components/StaffDatePicker.jsx';
import StaffSelect from '../components/StaffSelect.jsx';
import StaffTimePicker from '../components/StaffTimePicker.jsx';
import SlotMenuAssignments, { SlotMenuSummary } from '../components/SlotMenuAssignments.jsx';
import WeeklySchedulePanel from '../components/WeeklySchedulePanel.jsx';
import { staffSlotStatus, staffSlotStatusClass, useStaffSlotClock } from '../utils/staffSlotStatus.js';

const MEALS = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'lunch', label: 'Lunch' },
  { value: 'aperitivo', label: 'Aperitif' },
  { value: 'dinner', label: 'Dinner' },
];
const isValidTime = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
const dayBefore = (date) => {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() - 1);
  return value.toISOString().slice(0, 10);
};
const capacity = (tables) => tables.reduce((sum, table) => sum + (Number(table.seats) || 0), 0);
const formatDate = (date) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));

function Field({ id, label, hint, error, children }) {
  return (
    <div className="staff-field">
      <label htmlFor={id}>{label}</label>
      {cloneElement(children, typeof children.type === 'string'
        ? { 'aria-invalid': Boolean(error), 'aria-describedby': error ? `${id}-error` : undefined }
        : { invalid: Boolean(error), describedBy: error ? `${id}-error` : undefined })}
      {hint && <small>{hint}</small>}
      {error && <span id={`${id}-error`} className="staff-field-error" role="alert">{error}</span>}
    </div>
  );
}

function DailySlotManagement({ operation, dailyOpened, operations, weeklyPanel, weeklyRevision }) {
  const [viewDate, setViewDate] = useState(todayInHut);
  const nowKey = useStaffSlotClock();
  const [slots, setSlots] = useState([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [listError, setListError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [date, setDate] = useState(todayInHut);
  const [startTime, setStartTime] = useState('12:00');
  const [endTime, setEndTime] = useState('13:00');
  const [meal, setMeal] = useState('lunch');
  const [mode, setMode] = useState('manual');
  const [tables, setTables] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [timePatterns, setTimePatterns] = useState([]);
  const [pattern, setPattern] = useState('');
  const [catalogError, setCatalogError] = useState('');
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [newTableOpen, setNewTableOpen] = useState(false);
  const [newTableName, setNewTableName] = useState('');
  const [newTableSeats, setNewTableSeats] = useState('');
  const [addingTable, setAddingTable] = useState(false);
  const [newTableError, setNewTableError] = useState('');
  const [newTableFields, setNewTableFields] = useState({});
  const [removeMode, setRemoveMode] = useState(false);
  const [tableToRemove, setTableToRemove] = useState(null);
  const [removingTable, setRemovingTable] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [removeNotice, setRemoveNotice] = useState('');
  const [sourceDate, setSourceDate] = useState(() => dayBefore(todayInHut()));
  const [sourceSlots, setSourceSlots] = useState([]);
  const [sourceId, setSourceId] = useState('');
  const [loadingSource, setLoadingSource] = useState(false);
  const [sourceError, setSourceError] = useState('');
  const [saving, setSaving] = useState(false);
  const [checkingStep, setCheckingStep] = useState(false);
  const stepLock = useRef(false);
  const [step, setStep] = useState(1);
  const [draftMenus, setDraftMenus] = useState([]);
  const [draftEditing, setDraftEditing] = useState(false);
  const [assignmentWarning, setAssignmentWarning] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingSlot, setPendingSlot] = useState(null);
  const [createdSlot, setCreatedSlot] = useState(null);
  const [menuTarget, setMenuTarget] = useState(null);
  const [menuRevision, setMenuRevision] = useState(0);
  const successRef = useRef(null);
  const scheduleRef = useRef(null);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [serviceCheck, setServiceCheck] = useState({ key: '', slots: [], error: '' });
  const [serviceRetry, setServiceRetry] = useState(0);
  useEffect(() => {
    const reconnect = () => setServiceRetry(n => n + 1);
    window.addEventListener('online', reconnect);
    return () => window.removeEventListener('online', reconnect);
  }, []);
  const serviceKey = `${date}|${refresh}|${weeklyRevision}|${serviceRetry}`;
  const servicePending = serviceCheck.key !== serviceKey;
  const serviceError = servicePending ? '' : serviceCheck.error;
  const liveServiceErrors = getServiceErrors();
  const conflict = !servicePending && !serviceError && !Object.keys(liveServiceErrors).length
    ? findConflict(serviceCheck.slots) : null;
  const overlapMessage = conflict ? conflictMessage(conflict) : '';
  const newTableDuplicate = catalog.some(t => t.tableIdentifier === newTableName.trim());
  const newTableNameError = !newTableName.trim() ? 'Enter a table identifier.'
    : newTableName.trim().length > 50 ? 'Use at most 50 characters.'
    : newTableDuplicate ? 'A table with this identifier already exists. Select it from the catalog.' : newTableFields.tableIdentifier || '';
  const newTableSeatsError = !/^\d+$/.test(newTableSeats) || !Number.isSafeInteger(Number(newTableSeats)) || Number(newTableSeats) < 1
    ? 'Enter a positive whole number of seats.' : newTableFields.seats || '';
  const newTableValid = !newTableNameError && !newTableSeatsError;

  // Read once per date (not once per time change). Old responses cannot
  // validate a new date. The final submit still checks with the server.
  useEffect(() => {
    if (operation !== 'daily' || step !== 1 || !date || date < todayInHut()) return;
    let active = true;
    setServiceCheck({ key: '', slots: [], error: '' });
    listStaffSlots(date).then(data => {
      if (active) setServiceCheck({ key: serviceKey, slots: data.slots || [], error: '' });
    }).catch(error => {
      if (active) setServiceCheck({ key: serviceKey, slots: [], error: error.message || 'Could not verify the service time.' });
    });
    return () => { active = false; };
  }, [operation, step, date, serviceKey]);

  function findConflict(rows) {
    return rows.find(s => s.startTime.slice(0,5) < endTime && startTime < s.endTime.slice(0,5));
  }
  function conflictMessage(item) {
    return `The slot overlaps another slot (${item.startTime}–${item.endTime}). Choose a different time.`;
  }
  function clearServiceErrors() { setFieldErrors({}); setFormError(''); }


  useEffect(() => {
    if (!dailyOpened) return;
    let active = true;
    setLoadingCatalog(true);
    setCatalogError('');
    listSlotCatalog().then(data => {
      if (active) { setCatalog(data.tables); setTimePatterns(data.timePatterns); }
    }).catch(error => { if (active) setCatalogError(error.message); })
      .finally(() => { if (active) setLoadingCatalog(false); });
    return () => { active = false; };
  }, [refresh, dailyOpened]);

  useEffect(() => {
    if (!viewDate) { setSlots([]); return; }
    let active = true;
    setLoadingSlots(true);
    setSlots([]);
    setListError('');
    listStaffSlots(viewDate).then((data) => {
      if (active) setSlots(data.slots || []);
    }).catch((error) => { if (active) setListError(error.message); })
      .finally(() => { if (active) setLoadingSlots(false); });
    return () => { active = false; };
  }, [viewDate, refresh, weeklyRevision]);

  useEffect(() => {
    if (mode !== 'copy' || !sourceDate) return;
    let active = true;
    setLoadingSource(true);
    setSourceError('');
    setSourceId('');
    setSourceSlots([]);
    listStaffSlots(sourceDate).then((data) => {
      if (active) setSourceSlots(data.slots || []);
    }).catch((error) => {
      if (active) { setSourceSlots([]); setSourceError(error.message); }
    }).finally(() => { if (active) setLoadingSource(false); });
    return () => { active = false; };
  }, [mode, sourceDate]);

  const selectedSource = useMemo(() => sourceSlots.find((slot) => String(slot.id) === sourceId), [sourceSlots, sourceId]);
  const totalSeats = mode === 'manual' ? capacity(tables) : capacity(selectedSource?.tables || []);
  const tableCount = mode === 'manual' ? tables.length : selectedSource?.tables?.length || 0;

  function toggleTable(table) {
    setTables(previous => previous.some(t => t.tableId === table.tableId)
      ? previous.filter(t => t.tableId !== table.tableId) : [...previous, table]);
  }
  function choosePattern(value) {
    clearServiceErrors(); setPattern(value);
    if (value === '') return;
    const item = timePatterns[Number(value)];
    if (item) { if(item.meal!==meal) setDraftMenus([]); setMeal(item.meal); setStartTime(item.startTime); setEndTime(item.endTime); }
  }
  async function addTable() {
    setNewTableError('');
    if (!newTableValid || addingTable) return;
    const name = newTableName.trim();
    const seats = Number(newTableSeats);
    setAddingTable(true);
    try {
      const table = await createCatalogTable(name, seats);
      setCatalog(previous => [...previous, table].sort((a, b) => a.tableIdentifier.localeCompare(b.tableIdentifier)));
      setTables(previous => [...previous, table]);
      setNewTableOpen(false); setNewTableName(''); setNewTableSeats(''); setNewTableFields({});
    } catch (error) {
      const fields = {};
      const other = [];
      for (const detail of error.details || []) {
        if (!detail.message) continue;
        if (['tableIdentifier', 'seats'].includes(detail.field)) fields[detail.field] ||= detail.message;
        else other.push(detail.message);
      }
      if (error.code === 'TABLE_ALREADY_EXISTS') fields.tableIdentifier ||= 'A table with this identifier already exists. Select it from the catalog.';
      setNewTableFields(fields);
      setNewTableError(other.length ? [...new Set(other)].join(' ') : Object.keys(fields).length ? '' : error.message || 'Could not create the table.');
    }
    finally { setAddingTable(false); }
  }

  async function confirmRemoveTable() {
    if (!tableToRemove || removingTable) return;
    const table = tableToRemove;
    setRemovingTable(true);
    setRemoveError('');
    try {
      await deleteCatalogTable(table.tableId);
      setCatalog(previous => previous.filter(t => t.tableId !== table.tableId));
      setTables(previous => previous.filter(t => t.tableId !== table.tableId));
      setRemoveNotice(`${table.tableIdentifier} removed from the table catalog.`);
      setTableToRemove(null);
    } catch (error) {
      setRemoveError(error.message || 'Could not remove the table.');
      if (error.code === 'TABLE_IN_USE') setCatalog(old => old.map(t=>t.tableId===table.tableId?{...t,removable:false}:t));
    } finally {
      setRemovingTable(false);
    }
  }

  function getServiceErrors() {
    const errors = {};
    if (!date) errors.date = 'Choose a date.';
    else if (date < todayInHut()) errors.date = 'Choose today or a future date.';
    const hutNow = new Intl.DateTimeFormat('en-GB', { timeZone:'Europe/Rome', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(new Date());
    const dayParts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {timeZone:'Europe/Rome', year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date()).map(p=>[p.type,p.value]));
    const actualDay = `${dayParts.year}-${dayParts.month}-${dayParts.day}`;
    if (date === actualDay && isValidTime(startTime) && startTime <= hutNow) errors.startTime = 'Choose a service time in the future.';
    if (!meal) errors.meal = 'Choose a meal type.';
    if (!isValidTime(startTime)) errors.startTime = 'Enter a valid time (HH:MM).';
    if (!isValidTime(endTime) || (isValidTime(startTime) && endTime <= startTime)) errors.endTime = 'The end must be after the start, on the same day.';
    return errors;
  }

  function validate(includeTables = true) {
    const errors = getServiceErrors();
    if (includeTables && mode === 'copy' && !selectedSource) errors.sourceId = 'Choose the slot whose tables you want to copy.';
    if (includeTables && mode === 'manual' && tables.some(t => !catalog.some(c=>c.tableId===t.tableId && Number(c.seats)===Number(t.seats)))) errors.tables = 'The table catalog changed. Select valid tables again.';
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFormError('');
    if (saving || removingTable || addingTable || step === 3 || stepLock.current) return;
    if (step === 1) {
      if (!validate(false) || servicePending || serviceError || conflict) return;
      stepLock.current = true; setCheckingStep(true);
      try {
        const data = await listStaffSlots(date);
        const rows = data.slots || [];
        setServiceCheck({ key: serviceKey, slots: rows, error: '' });
        if (!findConflict(rows)) setStep(2);
      } catch (error) { setFormError(error.message || 'Could not verify the service time. Try again.'); }
      finally { stepLock.current = false; setCheckingStep(false); }
      return;
    }
    if ((mode === 'manual' && (newTableOpen || removeMode || loadingCatalog || catalogError)) || !validate()) return;
    if (step === 2) { setStep(3); return; }
  }

  function openFinalReview() {
    if (step !== 3 || saving || draftEditing) return;
    if (draftMenus.length > 1) { setFormError('Only one menu can be assigned to a slot. Remove the extra selections.'); return; }
    if (!validate()) { setStep(1); return; }
    const payload = { date, startTime, endTime, meal };
    if (mode === 'copy') payload.copyTablesFromSlotId = Number(sourceId);
    else payload.tables = tables.map((table) => ({
      tableIdentifier: table.tableIdentifier.trim(), seats: Number(table.seats),
    }));
    const slotTables = mode === 'copy' ? selectedSource.tables : payload.tables;
    // Snapshot the summary so the modal keeps its content while the form resets and it fades out.
    setPendingSlot({
      payload,
      menus: draftMenus.map(m => ({ ...m, payload: { ...m.payload } })),
      summary: {
        menus: draftMenus.map(m => m.name),
        date: formatDate(date), meal: mealLabel(meal), startTime, endTime, tables: slotTables, seats: capacity(slotTables),
        copiedFrom: mode === 'copy' ? `${formatDate(sourceDate)} · ${selectedSource.startTime}–${selectedSource.endTime} · ${mealLabel(selectedSource.meal)}` : null,
      },
    });
    setConfirmOpen(true);
  }

  async function handleConfirm() {
    if (saving || !pendingSlot || pendingSlot.menus.length > 1) return;
    setCreatedSlot(null);
    setAssignmentWarning('');
    setSaving(true);
    try {
      const result = await createStaffSlot(pendingSlot.payload);
      setCreatedSlot(result);
      let savedCount = 0;
      try {
        for (const menu of pendingSlot.menus) { await addSlotMenu(result.id, menu.payload); savedCount++; }
      } catch (error) {
        setAssignmentWarning(`Slot created. ${savedCount} of ${pendingSlot.menus.length} menus assigned. ${error.message} Open Manage menus in the schedule to finish assigning the remaining menus.`);
        setMenuTarget({ slot: result, created: false, remaining: pendingSlot.menus.slice(savedCount) });
      }
      setConfirmOpen(false);
      setStep(1); setDraftMenus([]); setDraftEditing(false); setMenuRevision(n => n + 1);
      setViewDate(date);
      setRefresh((n) => n + 1);
      setStartTime('12:00');
      setEndTime('13:00');
      setMeal('lunch');
      setMode('manual');
      setTables([]);
      setPattern('');
      setSourceId('');
      setFieldErrors({});
      // Keep the selected date for consecutive services; reset all other fields.
      requestAnimationFrame(() => successRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    } catch (error) {
      setConfirmOpen(false);
      setFormError(error.message || 'Could not create the slot.');
      const fieldMessages = {};
      for (const detail of error.details || []) {
        if (detail.field) fieldMessages[detail.field] = detail.message;
      }
      setFieldErrors(fieldMessages);
      setStep(fieldMessages.copyTablesFromSlotId || fieldMessages.tables ? 2 : 1);
    } finally { setSaving(false); }
  }

  return (
    <div className="staff-page staff-daily-slot-content">
      {assignmentWarning && <Alert variant="warning" dismissible onClose={()=>setAssignmentWarning('')}>{assignmentWarning}</Alert>}
      <section className="staff-panel" ref={scheduleRef}>
        <div className="staff-panel-heading"><div><h2>Daily schedule</h2><p>Manage the menus for each service.</p></div>
          <div className="staff-inline-date"><label htmlFor="staff-view-date">Date</label><StaffDatePicker id="staff-view-date" value={viewDate} onChange={value => { if (value !== viewDate) { setSlots([]); setLoadingSlots(true); setListError(''); setViewDate(value); } }} disabled={Boolean(menuTarget)} ariaLabel="Choose schedule date" /></div>
        </div>
        {listError && <Alert variant="danger" role="alert">{listError}</Alert>}
        {loadingSlots ? <p className="staff-muted" role="status"><Spinner animation="border" size="sm" as="span" /> Loading schedule…</p>
          : listError ? null : slots.length ? <div className="staff-slot-grid staff-daily-scroll" role="region" aria-label="Daily service slots, scroll horizontally">{slots.map((slot) => {
            const status = staffSlotStatus(slot, viewDate, nowKey);
            return (
            <article className={`staff-slot-card ${createdSlot?.id === slot.id ? 'staff-slot-card--created' : ''}`} key={slot.id}>
              <div className="staff-slot-card-top"><span className="staff-slot-category">{mealLabel(slot.meal)}</span>
                <span className={staffSlotStatusClass(status)}>{status}</span></div>
              <h3>{slot.startTime} <span>–</span> {slot.endTime}</h3>
              <p>{slot.tables.length} {slot.tables.length === 1 ? 'table' : 'tables'} · {capacity(slot.tables)} seats</p>
              <div className="staff-slot-tables">{slot.tables.length ? slot.tables.map((t) => (
                <span key={t.tableId}>{t.tableIdentifier}: {t.seats}</span>
              )) : <em>No tables assigned · 0 seats available</em>}</div>
              <SlotMenuSummary slot={slot} revision={menuRevision} disabled={Boolean(menuTarget)} onOpen={s=>setMenuTarget({slot:s,created:false})}/>
            </article>
          ); })}</div> : <div className="staff-empty"><h3>No slots for this date</h3><p>Create one below to set up a new service.</p></div>}
      </section>

      {menuTarget && <SlotMenuAssignments managementDrawer key={menuTarget.slot.id} slot={menuTarget.slot} created={menuTarget.created} initialPending={menuTarget.remaining} initialError={menuTarget.remaining ? assignmentWarning : undefined} onChanged={()=>setMenuRevision(n=>n+1)} onClose={()=>setMenuTarget(null)}/>}
      {operations}
      <div className="staff-slot-operation-detail" id="staff-operation-daily" hidden={operation !== 'daily'}>
      {dailyOpened && <div className="staff-menu-daily-wrapper">
      <section className="staff-panel staff-create-panel" aria-labelledby="staff-create-title">
        <div className="staff-panel-heading"><h2 id="staff-create-title">Create a slot</h2></div>
        {createdSlot && (
          <div className="staff-created" role="status" ref={successRef}>
            <span className="staff-created-check" aria-hidden="true">✓</span>
            <div className="staff-created-content">
              <strong>Slot created successfully</strong>
              <p>{formatDate(createdSlot.date)} · {mealLabel(createdSlot.meal)} · {createdSlot.startTime}–{createdSlot.endTime} · {createdSlot.tables?.length || 0} tables · {capacity(createdSlot.tables || [])} seats</p>
              <div className="staff-created-actions">
                <button type="button" onClick={() => scheduleRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>View in schedule</button>
                <button type="button" onClick={() => { setCreatedSlot(null); document.getElementById('slot-meal')?.focus(); }}>Create another</button>
              </div>
            </div>
            <button type="button" className="staff-created-dismiss" aria-label="Dismiss confirmation" onClick={() => setCreatedSlot(null)}>×</button>
          </div>
        )}
        {formError && <Alert variant="danger" role="alert">{formError}</Alert>}
        <div className="staff-slot-wizard-steps" aria-label="Slot creation progress">
          {['Service details','Table configuration','Menus (optional)'].map((label,i)=><div key={label} className={`staff-wizard-step ${step===i+1?'is-current':step>i+1?'is-complete':''}`} aria-current={step===i+1?'step':undefined}><span>{step>i+1?'✓':i+1}</span><strong>{label}</strong></div>)}
        </div>
        <form onSubmit={handleSubmit} noValidate hidden={step===3}>
          {step===1 && <><h3 className="staff-wizard-heading">Service details</h3>
          <div className="staff-pattern-choice">
            <Field id="slot-pattern" label="Service time" hint="Reuse an existing time or define a new one.">
              <StaffSelect id="slot-pattern" value={pattern} onChange={choosePattern}
                options={[{ value: '', label: 'Define a new time' }, ...timePatterns.map((t, index) => ({ value: String(index), label: `${mealLabel(t.meal)} · ${t.startTime}–${t.endTime}` }))]}
                placeholder="Define a new time" disabled={saving || loadingCatalog || checkingStep}/>
            </Field>
          </div>
          <div className="staff-form-grid">
            <Field id="slot-date" label="Service date" error={liveServiceErrors.date || fieldErrors.date}>
              <StaffDatePicker id="slot-date" value={date} onChange={value => { clearServiceErrors(); setDate(value); }} min={todayInHut()} disabled={saving || checkingStep} ariaLabel="Choose service date"/>
            </Field>
            <Field id="slot-meal" label="Meal type" error={liveServiceErrors.meal || fieldErrors.meal}>
              <StaffSelect id="slot-meal" value={meal} onChange={value => { clearServiceErrors(); if(value!==meal) setDraftMenus([]); setMeal(value); setPattern(''); }} options={MEALS} disabled={saving || checkingStep} placeholder="Choose meal"/>
            </Field>
            <Field id="slot-start" label="Start time" error={liveServiceErrors.startTime || overlapMessage || fieldErrors.startTime}>
              <StaffTimePicker id="slot-start" label="Start time" value={startTime} onChange={value => { clearServiceErrors(); setStartTime(value); setPattern(''); }} disabled={saving || checkingStep}/>
            </Field>
            <Field id="slot-end" label="End time" error={liveServiceErrors.endTime || fieldErrors.endTime}>
              <StaffTimePicker id="slot-end" label="End time" value={endTime} onChange={value => { clearServiceErrors(); setEndTime(value); setPattern(''); }} disabled={saving || checkingStep}/>
            </Field>
          </div>
          {servicePending && !Object.keys(liveServiceErrors).length && <p role="status" className="staff-hint">Checking the service schedule…</p>}
          {serviceError && <p role="alert" className="staff-field-error">{serviceError} Select another date or reload the page to retry.</p>}
          <div className="staff-menu-footer staff-wizard-footer"><button type="submit" className="staff-primary-button" disabled={checkingStep || servicePending || Boolean(serviceError || conflict) || Object.keys(liveServiceErrors).length > 0}>{checkingStep ? 'Checking…' : 'Next step'} <span aria-hidden="true">→</span></button></div></>}
          {step===2 && <><div className="staff-panel-heading staff-table-heading"><h3>Table configuration</h3></div>
          <fieldset className="staff-mode-picker" disabled={saving || removeMode || removingTable}>
            <legend className="visually-hidden">Choose a table configuration method</legend>
            <label className={mode === 'manual' ? 'selected' : ''}><input type="radio" name="table-mode" value="manual" checked={mode === 'manual'} onChange={() => setMode('manual')} /> Choose existing tables</label>
            <label className={mode === 'copy' ? 'selected' : ''}><input type="radio" name="table-mode" value="copy" checked={mode === 'copy'} onChange={() => setMode('copy')} /> Copy tables from another slot</label>
          </fieldset>
          {mode === 'manual' ? (
            <div className="staff-table-editor">
              {removeMode
                ? <p className="staff-field-warning" role="status">Tables used by an existing slot cannot be removed.</p>
                : <p className="staff-hint">Select tables with fixed seats for this service. Without tables, the slot cannot receive bookings.</p>}
              {catalogError && <Alert variant="danger">{catalogError}</Alert>}
              {loadingCatalog ? <p role="status">Loading tables…</p> : <div className={`staff-catalog-grid ${removeMode ? "is-removing" : ""}`}>{catalog.map(table => (
                <div className="staff-catalog-entry" key={table.tableId}>
                  {removeMode ? <div className="staff-catalog-table staff-catalog-maintenance">
                    <span><strong>{table.tableIdentifier}</strong><small>{table.seats} {table.seats === 1 ? 'seat' : 'seats'}</small></span>
                    {table.removable === false ? <span className="staff-catalog-in-use" title="Used by an existing slot">In use</span> : <button type="button" className="staff-catalog-remove" aria-label={`Remove ${table.tableIdentifier}`} disabled={removingTable} onClick={() => { setRemoveNotice(''); setRemoveError(''); setTableToRemove(table); }}>Remove</button>}
                  </div> : <label className={`staff-catalog-table ${tables.some(t => t.tableId === table.tableId) ? 'selected' : ''}`}>
                    <input type="checkbox" aria-label={`${table.tableIdentifier} ${table.seats} ${table.seats === 1 ? 'seat' : 'seats'}`} checked={tables.some(t => t.tableId === table.tableId)} onChange={() => toggleTable(table)} disabled={saving}/>
                    <span><strong>{table.tableIdentifier}</strong><small>{table.seats} {table.seats === 1 ? 'seat' : 'seats'}</small></span>
                  </label>}
                </div>
              ))}</div>}
              <div className="staff-catalog-actions">
                <button className="staff-table-action staff-table-action-add" type="button" disabled={saving || addingTable || loadingCatalog || removeMode || Boolean(catalogError)} onClick={() => setNewTableOpen(v => !v)}>{newTableOpen ? 'Close new table form' : '+ Define a new table'}</button>
                <button className="staff-table-action staff-table-action-remove" type="button" aria-pressed={removeMode} disabled={saving || addingTable || loadingCatalog || newTableOpen || removingTable || Boolean(catalogError)} onClick={() => { setRemoveMode(v => !v); setRemoveNotice(''); }}>{removeMode ? 'Finish removing tables' : '− Remove a table'}</button>
              </div>
              {removeNotice && <Alert variant="success" role="status">{removeNotice}</Alert>}
              {newTableOpen && <div className="staff-new-table">
                <Field id="new-table-name" label="Table identifier" error={newTableNameError}><input id="new-table-name" value={newTableName} maxLength={50} onChange={e => { setNewTableName(e.target.value); setNewTableError(''); setNewTableFields(old => ({ ...old, tableIdentifier: '' })); }} disabled={addingTable} placeholder="e.g. Terrace 1"/></Field>
                <Field id="new-table-seats" label="Fixed seats" error={newTableSeatsError}><input id="new-table-seats" type="number" min="1" step="1" value={newTableSeats} onChange={e => { setNewTableSeats(e.target.value); setNewTableError(''); setNewTableFields(old => ({ ...old, seats: '' })); }} disabled={addingTable}/></Field>
                <button type="button" className="staff-primary-button" onClick={addTable} disabled={addingTable || !newTableValid}>{addingTable ? 'Creating…' : 'Create table'}</button>
                {newTableError && <p role="alert" className="staff-field-error">{newTableError}</p>}
              </div>}
            </div>
          ) : (
            <div className="staff-copy-options">
              <div className="staff-copy-grid">
                <Field id="copy-source-date" label="Date of existing slot">
                  <StaffDatePicker id="copy-source-date" value={sourceDate} onChange={value => { if (value !== sourceDate) { setSourceId(''); setSourceSlots([]); setLoadingSource(true); setSourceError(''); setSourceDate(value); } }} disabled={saving} ariaLabel="Choose source slot date" preferredPlacement="above"/>
                </Field>
                <Field id="copy-source-slot" label="Existing slot" error={fieldErrors.sourceId || fieldErrors.copyTablesFromSlotId || (!loadingSource && !sourceError && sourceSlots.length > 0 && !sourceId ? "Choose an existing slot." : "")}>
                  <StaffSelect id="copy-source-slot" value={sourceId} onChange={value => { setSourceId(value); setFieldErrors(old => ({ ...old, sourceId: "", copyTablesFromSlotId: "" })); }}
                    placeholder={loadingSource ? 'Loading…' : 'Choose a slot'}
                    options={sourceSlots.map((s) => ({ value: s.id, label: `${s.startTime}–${s.endTime} · ${mealLabel(s.meal)} · ${s.tables.length} tables` }))}
                    disabled={saving || loadingSource || sourceSlots.length === 0} preferredPlacement="above"/>
                </Field>
              </div>
              {sourceError && <Alert variant="danger" role="alert">{sourceError}</Alert>}
              {!loadingSource && !sourceError && sourceSlots.length === 0 && <p className="staff-field-warning" role="status">No existing slots on this date. Try another date.</p>}
              {selectedSource && <div className="staff-copy-preview"><strong>Tables to copy</strong><div className="staff-slot-tables">{selectedSource.tables.map((t) => <span key={t.tableId}>{t.tableIdentifier}: {t.seats}</span>)}{!selectedSource.tables.length && <em>Empty table set (zero seats)</em>}</div></div>}
            </div>
          )}
          {fieldErrors.tables && <p className="staff-field-error" role="alert">{fieldErrors.tables}</p>}
          <div className="staff-form-footer staff-wizard-table-footer">
            <button type="button" className="staff-navigation-back" onClick={()=>setStep(1)} disabled={addingTable || removingTable || newTableOpen || removeMode}>← Back</button>
            <div className="staff-capacity-summary">
              <span className="staff-capacity-label">Total slot capacity</span>
              <div className="staff-capacity-metrics">
                <span><strong>{totalSeats}</strong> {totalSeats === 1 ? 'seat' : 'seats'}</span>
                <span className="staff-capacity-separator" aria-hidden="true">·</span>
                <span><strong>{tableCount}</strong> {tableCount === 1 ? 'table' : 'tables'}</span>
              </div>
            </div>
            <button className="staff-primary-button" type="submit" disabled={saving || addingTable || removingTable || (mode === 'copy' && (loadingSource || Boolean(sourceError) || !selectedSource)) || (mode === 'manual' && (newTableOpen || removeMode || loadingCatalog || Boolean(catalogError)))}>Next step <span aria-hidden="true">→</span></button>
          </div></>}
        </form>
        {step===3 && <SlotMenuAssignments key={meal} slot={{date,meal,startTime,endTime}} draft pendingDraft={draftMenus} onDraftChange={setDraftMenus} onEditingChange={setDraftEditing} onClose={()=>setStep(2)} onReview={openFinalReview} />}

      </section>

      <Modal show={Boolean(tableToRemove)} onHide={() => { if (!removingTable) setTableToRemove(null); }} centered backdrop="static" keyboard={!removingTable} aria-labelledby="remove-table-title" dialogClassName="staff-confirm-modal eh-dialog" backdropClassName="eh-cancel-backdrop">
        <Modal.Header closeButton={!removingTable}>
          <div><p className="eh-dialog-eyebrow">Table configuration</p><Modal.Title as="h2" id="remove-table-title">Remove table?</Modal.Title></div>
        </Modal.Header>
        <Modal.Body>
          <p className="staff-confirm-intro staff-remove-table-intro">Remove <strong>{tableToRemove?.tableIdentifier}</strong> from the table catalog? This action cannot be undone.</p>
          {removeError && <Alert variant="danger" role="alert">{removeError}</Alert>}
        </Modal.Body>
        <Modal.Footer>
          <button type="button" className="staff-outline-button" disabled={removingTable} onClick={() => setTableToRemove(null)}>Cancel</button>
          <button type="button" className="staff-catalog-confirm-remove" disabled={removingTable || catalog.some(t=>t.tableId===tableToRemove?.tableId && t.removable===false)} onClick={confirmRemoveTable}>{removingTable ? 'Removing…' : 'Remove table'}</button>
        </Modal.Footer>
      </Modal>

      </div>}
      </div>
      {weeklyPanel}
      <SlotConfirmModal show={confirmOpen} summary={pendingSlot?.summary} onCancel={() => setConfirmOpen(false)} onConfirm={handleConfirm} busy={saving} />
    </div>
  );
}

const OPERATIONS = [
  { id: 'daily', title: 'Create a new slot', description: 'Configure a new service slot.' },
  { id: 'weekly', title: 'Repeat weekly schedule', description: 'Reuse an entire week of service slots in another week.' },
];

export default function SlotManagementPage() {
  const [operation, setOperation] = useState(null);
  const [dailyOpened, setDailyOpened] = useState(false);
  const [weeklyOpened, setWeeklyOpened] = useState(false);
  const [weeklyRevision, setWeeklyRevision] = useState(0);

  function toggleOperation(id) {
    if (id === 'daily') setDailyOpened(true);
    else setWeeklyOpened(true);
    setOperation(current => current === id ? null : id);
  }

  return (
    <div className="staff-page staff-slots-page">
      <div className="staff-page-heading">
        <div><h1>Slot management</h1>
          </div>
      </div>
      <div className={`staff-slot-workspace ${operation ? 'has-operation' : ''}`}>
        <DailySlotManagement operation={operation} dailyOpened={dailyOpened} weeklyRevision={weeklyRevision}
          operations={<div className="staff-slot-operations" aria-label="Slot management operations">
          {OPERATIONS.map(item => (
            <button key={item.id} type="button" className={`staff-operation-card ${operation === item.id ? 'is-selected' : ''}`}
              aria-expanded={operation === item.id} aria-controls={`staff-operation-${item.id}`} onClick={() => toggleOperation(item.id)}>
              <span className="staff-operation-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                  {item.id === 'daily' ? <><rect x="3" y="4" width="17" height="17" rx="3"/><path d="M7 2v4M16 2v4M3 9h17M12 12v6m-3-3h6"/></> : <><path d="M20 7H7a4 4 0 0 0-4 4M16 3l4 4-4 4M4 17h13a4 4 0 0 0 4-4M8 13l-4 4 4 4"/></>}
                </svg>
              </span>
              <span className="staff-operation-copy"><strong>{item.title}</strong><small>{item.description}</small>

              </span>
              <span className="staff-operation-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m9 5 7 7-7 7" strokeLinecap="round" strokeLinejoin="round"/></svg></span>
            </button>
          ))}
        </div>}
          weeklyPanel={<div className="staff-slot-operation-detail" id="staff-operation-weekly" hidden={operation !== 'weekly'}>{weeklyOpened && <WeeklySchedulePanel active={operation === 'weekly'} onCopied={() => setWeeklyRevision(n => n + 1)} />}</div>}
        />
      </div>
    </div>
  );
}
