import { Fragment, useEffect, useRef, useState } from 'react';
import { Alert, Spinner } from 'react-bootstrap';
import { Link } from 'react-router';
import { mealLabel, todayInHut } from '../api/slots.js';
import { listStaffOverview } from '../api/occupancy.js';
import { SlotMenuSummary } from '../components/SlotMenuAssignments.jsx';
import StaffDatePicker from '../components/StaffDatePicker.jsx';
import { hutNowKey } from '../utils/bookingList.js';
import '../styles/staff-menus.css';
import '../styles/staff-occupancy.css';

const MEALS = ['breakfast', 'lunch', 'aperitivo', 'dinner'];
const displaySeats = value => value ?? '—';

function occupancyPercent(slot) {
  if (slot.bookedSeats === null || slot.configuredSeats === 0) return null;
  return slot.bookedSeats / slot.configuredSeats * 100;
}

function percentLabel(percent) {
  return percent === null ? '—' : `${percent === 100 ? 100 : Math.min(99, Math.round(percent))}%`;
}

function tableBookedSeats(table) {
  return Number.isInteger(table.freeSeats) && table.freeSeats >= 0 && table.freeSeats <= table.seats
    ? table.seats - table.freeSeats : null;
}

function tableUsage(tables) {
  const counts = tables.map(tableBookedSeats);
  return { total: tables.length, booked: counts.includes(null) ? null : counts.filter(count => count > 0).length };
}

function tableUsageLabel({ total, booked }) {
  return `${displaySeats(booked)}/${total} tables booked`;
}

function occupancyTone(percent) {
  if (percent >= 100) return '#947252';
  if (percent >= 85) return '#ad8b65';
  if (percent >= 65) return '#baa27e';
  if (percent >= 45) return '#a8ac86';
  return '#839d82';
}

function slotStatus(slot) {
  if (slot.status !== 'available') return 'Not bookable';
  // No capacity was ever set up, so 0 remaining seats does not mean sold out.
  if (slot.configuredSeats === 0) return 'No tables';
  // Nobody can book once the slot has started. The periodic refresh keeps this current.
  const now = hutNowKey();
  if (`${slot.date}T${slot.endTime}` <= now) return 'Ended';
  if (`${slot.date}T${slot.startTime}` <= now) return 'In progress';
  if (slot.bookedSeats === null) return 'Unknown';
  if (slot.remainingSeats === 0) return 'Full';
  return 'Available';
}

function OccupancyIndicator({ slot, compact = false }) {
  const percent = occupancyPercent(slot);
  const label = percentLabel(percent);
  return (
    <div className={`occupancy-indicator${compact ? ' occupancy-indicator--compact' : ''}`}>
      <div className="occupancy-bar-heading">
        {!compact && <span>Occupancy</span>}
        <strong>{label}</strong>
      </div>
      {percent !== null && <progress aria-label={`Occupancy for ${mealLabel(slot.meal)} ${slot.startTime}`} max={100} value={percent} style={{ '--occupancy-fill': occupancyTone(percent) }} />}
      {!compact && <small>{slot.configuredSeats === 0 ? 'No seats to book' : percent === null ? 'Occupancy unavailable' : `${slot.bookedSeats} of ${slot.configuredSeats} seats booked`}</small>}
    </div>
  );
}

function SlotStatus({ slot }) {
  const status = slotStatus(slot);
  const style = status === 'Full' ? ' occupancy-status--full' : status !== 'Available' ? ' staff-status--off' : '';
  return <span className={`staff-status${style}`}>{status}</span>;
}

function SlotDetails({ slot, compact = false }) {
  const usage = tableUsage(slot.tables);
  return <>
    <div className="occupancy-tables">
      <div className="occupancy-tables-heading">
        <small className="staff-menu-kicker">TABLES</small>
        <small>{tableUsageLabel(usage)}</small>
      </div>
      {slot.tables.length ? <>
        {!compact && <small className="occupancy-tables-hint">Booked / total seats</small>}
        <div className="occupancy-table-chips">{slot.tables.map(table => {
          const booked = tableBookedSeats(table);
          const tone = booked === null ? 'unknown' : booked === 0 ? 'free' : booked === table.seats ? 'full' : 'partial';
          return <span className={`occupancy-table-chip is-${tone}`} key={table.tableId} title={booked === null ? `${table.tableIdentifier}: seat occupancy unavailable` : `${table.tableIdentifier}: ${booked} of ${table.seats} seats booked`}>
            <span>{table.tableIdentifier}</span><strong>{displaySeats(booked)}/{table.seats}</strong>
          </span>;
        })}</div>
      </> : <p className="staff-muted">No tables configured</p>}
    </div>
    <SlotMenuSummary slot={slot} />
  </>;
}

function OccupancyCard({ slot }) {
  return (
    <article className="staff-slot-card occupancy-card">
      <div className="staff-slot-card-top"><span className="staff-slot-category">{mealLabel(slot.meal)}</span><SlotStatus slot={slot} /></div>
      <h3>{slot.startTime} <span>–</span> {slot.endTime}</h3>
      <p>{slot.tables.length} {slot.tables.length === 1 ? 'table' : 'tables'} · {slot.configuredSeats} configured seats</p>
      <div className="occupancy-seat-pair">
        <div className="occupancy-seat occupancy-seat--booked"><span>Booked seats</span><strong>{displaySeats(slot.bookedSeats)}</strong></div>
        <div className="occupancy-seat occupancy-seat--remaining"><span>Remaining seats</span><strong>{displaySeats(slot.remainingSeats)}</strong></div>
      </div>
      <OccupancyIndicator slot={slot} />
      <div className="occupancy-card-details"><SlotDetails slot={slot} /></div>
    </article>
  );
}

function OccupancyTable({ slots }) {
  const [expanded, setExpanded] = useState(new Set());
  function toggle(id) {
    setExpanded(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  return (
    <div className="occupancy-table-scroll" role="region" aria-label="Daily slot occupancy table" tabIndex={0}>
      <table className="occupancy-table" role="table">
        <colgroup><col className="occupancy-col-service" /><col className="occupancy-col-number" /><col className="occupancy-col-number" /><col className="occupancy-col-number" /><col className="occupancy-col-progress" /><col className="occupancy-col-status" /><col className="occupancy-col-details" /></colgroup>
        <thead role="rowgroup"><tr role="row">{['Service / Time', 'Seats', 'Booked', 'Remaining', 'Occupancy', 'Status', 'Details'].map(label => <th key={label} scope="col" role="columnheader">{label}</th>)}</tr></thead>
        <tbody role="rowgroup">{slots.map(slot => {
          const isExpanded = expanded.has(slot.id);
          return <Fragment key={slot.id}>
            <tr role="row" className={`occupancy-data-row${isExpanded ? ' is-expanded' : ''}`}>
              <th scope="row" role="rowheader"><strong>{mealLabel(slot.meal)}</strong><small>{slot.startTime} – {slot.endTime}</small></th>
              <td role="cell" className="occupancy-number"><span className="occupancy-mobile-label" aria-hidden="true">Seats</span>{slot.configuredSeats}</td>
              <td role="cell" className="occupancy-number occupancy-number--booked"><span className="occupancy-mobile-label" aria-hidden="true">Booked</span>{displaySeats(slot.bookedSeats)}</td>
              <td role="cell" className="occupancy-number"><span className="occupancy-mobile-label" aria-hidden="true">Remaining</span>{displaySeats(slot.remainingSeats)}</td>
              <td role="cell" className="occupancy-progress-cell"><span className="occupancy-mobile-label" aria-hidden="true">Occupancy</span><OccupancyIndicator slot={slot} compact /></td><td role="cell" className="occupancy-status-cell"><SlotStatus slot={slot} /></td>
              <td role="cell" className="occupancy-action-cell"><button type="button" className="occupancy-detail-button occupancy-row-toggle" aria-expanded={isExpanded} aria-label={`${isExpanded ? 'Hide' : 'Show'} details for ${mealLabel(slot.meal)} ${slot.startTime}`} onClick={() => toggle(slot.id)}><span>{isExpanded ? 'Hide details' : 'View details'}</span><svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m4 6 4 4 4-4" /></svg></button></td>
            </tr>
            {isExpanded && <tr role="row" className="occupancy-expanded-row"><td role="cell" colSpan={7}><div className="occupancy-table-details"><SlotDetails slot={slot} compact /></div></td></tr>}
          </Fragment>;
        })}</tbody>
      </table>
    </div>
  );
}

function OccupancyCards({ slots }) {
  const scrollRef = useRef(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const element = scrollRef.current;
    function update() {
      setEdges({ left: element.scrollLeft > 2, right: element.scrollLeft + element.clientWidth < element.scrollWidth - 2 });
    }
    update();
    element.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(element);
    return () => { element.removeEventListener('scroll', update); window.removeEventListener('resize', update); observer?.disconnect(); };
  }, [slots.length]);
  function scroll(direction) {
    const element = scrollRef.current;
    element.scrollBy({ left: direction * element.clientWidth * 0.9, behavior: 'smooth' });
  }
  return <>
    <div className="occupancy-carousel-actions">
      <small>{slots.length} scheduled {slots.length === 1 ? 'slot' : 'slots'}</small>
      <div className="occupancy-scroll-buttons">
        <button type="button" aria-label="Scroll slots left" disabled={!edges.left} onClick={() => scroll(-1)}>‹</button>
        <button type="button" aria-label="Scroll slots right" disabled={!edges.right} onClick={() => scroll(1)}>›</button>
      </div>
    </div>
    <div className="occupancy-carousel" role="region" aria-label="Daily service slots, scroll horizontally" tabIndex={0} ref={scrollRef}>{slots.map(slot => <OccupancyCard key={slot.id} slot={slot} />)}</div>
  </>;
}

export default function StaffDashboardPage() {
  const [date, setDate] = useState(todayInHut);
  const [meal, setMeal] = useState('all');
  const [view, setView] = useState('cards');
  const [schedule, setSchedule] = useState(null);
  const current = schedule?.date === date ? schedule : null;
  const slots = current?.slots ?? [];
  const loading = current === null;
  const error = current?.error ?? '';

  useEffect(() => {
    let active = true;
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      try {
        const data = await listStaffOverview(date);
        if (active) setSchedule({ date, ...data, error: '' });
      } catch (err) {
        if (active) setSchedule({ date, slots: [], error: err.message || 'Unable to load slots.' });
      } finally { pending = false; }
    }
    function onVisible() { if (document.visibilityState === 'visible') void refresh(); }
    function onFocus() { void refresh(); }
    void refresh();
    const timer = window.setInterval(onVisible, 30000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onFocus);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onFocus);
    };
  }, [date]);

  const countsKnown = slots.every(slot => slot.bookedSeats !== null);
  const configuredSeats = slots.reduce((sum, slot) => sum + slot.configuredSeats, 0);
  const bookedSeats = countsKnown ? slots.reduce((sum, slot) => sum + slot.bookedSeats, 0) : null;
  const remainingSeats = countsKnown ? slots.reduce((sum, slot) => sum + slot.remainingSeats, 0) : null;
  const dailyPercent = occupancyPercent({ configuredSeats, bookedSeats });
  const dailyTables = tableUsage(slots.flatMap(slot => slot.tables));
  const statsReady = !loading && !error;
  const visible = slots.filter(slot => meal === 'all' || slot.meal === meal);
  const stats = [
    ['Scheduled slots', slots.length, ''],
    ['Configured seats', configuredSeats, ''],
    ['Booked seats', bookedSeats, ' occupancy-stat--booked'],
    ['Remaining seats', remainingSeats, ' occupancy-stat--remaining'],
  ];

  return (
    <div className="staff-page staff-occupancy">
      <div className="staff-page-heading"><div><p className="staff-eyebrow">OPERATIONS CENTER</p><h1>Overview</h1><p>Manage the schedule and keep the hut ready for its guests.</p></div><Link to="/staff/slots" className="staff-primary-button occupancy-manage-link">Manage slots <svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8h10m-4-4 4 4-4 4" /></svg></Link></div>
      <section className="staff-panel occupancy-summary">
        <div className="staff-overview-date occupancy-summary-date">
          <label htmlFor="staff-overview-date">View schedule for</label>
          <StaffDatePicker id="staff-overview-date" value={date} onChange={setDate} ariaLabel="Choose schedule date" />
        </div>
        <div className="occupancy-summary-content" aria-live="polite" aria-label="Daily totals" role="group">
          <div className="staff-stats occupancy-stats">
            {stats.map(([label, value, tone]) => <div className={`staff-stat${tone}`} key={label}><span>{label}</span><strong>{statsReady ? displaySeats(value) : '—'}</strong></div>)}
          </div>
          <div className="staff-stat occupancy-daily-stat">
            <div className="occupancy-daily-meter">
              <span>Daily occupancy</span>
              {statsReady && dailyPercent !== null && <progress aria-label="Daily occupancy percentage" max={100} value={dailyPercent} style={{ '--occupancy-fill': occupancyTone(dailyPercent) }} />}
              <strong>{statsReady ? percentLabel(dailyPercent) : '—'}</strong>
            </div>
            {statsReady && dailyTables.total > 0 && <div className="occupancy-daily-tables">
              <span>Tables booked across slots</span>
              <strong>{displaySeats(dailyTables.booked)}<span className="occupancy-daily-total">/{dailyTables.total}</span></strong>
            </div>}
          </div>
        </div>
      </section>
      {error && <Alert variant="danger" role="alert">{error}</Alert>}
      {current?.warning && <Alert variant="warning" role="alert">{current.warning}</Alert>}
      <section className="staff-panel occupancy-panel">
        <div className="staff-panel-heading occupancy-panel-heading"><h2>Daily schedule</h2>
          <div className="occupancy-view-switch" role="group" aria-label="Schedule view">
            {['cards', 'table'].map(mode => <button key={mode} type="button" aria-pressed={view === mode} onClick={() => setView(mode)}>{mode === 'cards' ? 'Cards' : 'Table'}</button>)}
          </div>
        </div>
        <div className="occupancy-filters" role="group" aria-label="Filter by service">
          {['all', ...MEALS].map(value => <button type="button" key={value} aria-pressed={meal === value} onClick={() => setMeal(value)}>{value === 'all' ? 'All services' : mealLabel(value)}</button>)}
        </div>
        {loading && <p className="staff-muted"><Spinner animation="border" size="sm" as="span" /> Loading slots…</p>}
        {!loading && !error && !slots.length && <div className="staff-empty"><h3>No slots configured</h3><p>Start by adding a service slot and setting its table capacities.</p><Link to="/staff/slots" className="staff-primary-button">Create a slot</Link></div>}
        {!loading && !error && slots.length > 0 && !visible.length && <div className="staff-empty"><h3>No matching slots</h3><p>Choose another service to view more slots.</p><button className="occupancy-detail-button" type="button" onClick={() => setMeal('all')}>Show all services</button></div>}
        {!loading && !error && visible.length > 0 && (view === 'cards' ? <OccupancyCards key={`${date}-${meal}`} slots={visible} /> : <OccupancyTable key={`${date}-${meal}`} slots={visible} />)}
      </section>
    </div>
  );
}
