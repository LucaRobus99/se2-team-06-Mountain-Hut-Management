import { useEffect, useId, useRef, useState } from 'react';
import { Alert, Modal } from 'react-bootstrap';
import { listMenus, listSlotMenus, addSlotMenu, updateSlotMenu, deleteSlotMenu } from '../api/menus.js';
import { menuToHtml, htmlToMenuText } from '../utils/menuContent.js';
import { mealLabel } from '../api/slots.js';
import { MenuDrawer, MenuPreviewDrawer, MenuPreviewContent } from './MenuDrawer.jsx';
import { StaffMenuEditor } from './StaffMenuEditor.jsx';
import '../styles/staff-menus.css';

const nameKey = name => name.trim().toLowerCase();
const canonicalContent = content => menuToHtml(htmlToMenuText(content));

function MenuPreview({ onClick, menuName }) {
  return <button type="button" className="staff-menu-action staff-menu-preview-button" aria-label={menuName ? `View menu: ${menuName}` : undefined} onClick={onClick}>View menu <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round"/></svg></button>;
}

export default function SlotMenuAssignments({ slot, created = false, onClose, onChanged, draft = false, pendingDraft, onDraftChange, onEditingChange, onReview, initialPending, initialError, managementDrawer = false }) {
  const [view, setView] = useState(null);
  const [allLibrary, setLibrary] = useState([]);
  const library = allLibrary.filter(m => m.meal === slot.meal);
  const [editorBusy, setEditorBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [browse, setBrowse] = useState(null);
  const browseId = useId();
  const [localPending, setLocalPending] = useState(() => (initialPending || []).map((m,i)=>({...m,key:m.key || `retry:${i}`,content:m.content || m.payload.content})));
  const pending = draft ? pendingDraft : localPending;
  const setPending = draft ? onDraftChange : setLocalPending;
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  useEffect(()=>{onEditingChange?.(Boolean(editing)); return ()=>onEditingChange?.(false);},[editing,onEditingChange]);
  const [error, setError] = useState(initialError || '');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [reload, setReload] = useState(0);
  const slotId = slot.id;
  useEffect(() => {
    let active = true;
    Promise.all([draft ? Promise.resolve({meal:slot.meal,menus:[],editable:true}) : listSlotMenus(slotId), listMenus()]).then(([v, menus]) => { if (active) { setView(v); setLibrary(menus); } }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [slotId, reload, draft, slot.meal]);
  async function mutate(fn) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await fn(); } catch (e) { setError(e.message); } finally {
      try { setView(await listSlotMenus(slotId)); onChanged?.(); } catch (e) { setError(old => [old, e.message].filter(Boolean).join(' ')); }
      lock.current = false; setBusy(false);
    }
  }
  function requestRemove(menu) {
    setConfirmation({title:'Remove menu?', message:`Remove ${menu.name} from this service only? Other services remain unchanged.`, action:()=>mutate(async()=>{await deleteSlotMenu(slotId,menu.id);setBrowse(true);setSearch('');})});
  }
  function pick(menu) {
    if (!view?.editable || view.menus.length || pending.length || lock.current) return;
    const key = `template:${menu.id}`;
    if ([...pending, ...(view?.menus || [])].some(m => nameKey(m.name) === nameKey(menu.name) || m.key === key || m.sourceMenuId === menu.id || m.payload?.sourceMenuId === menu.id)) return;
    setPending(old => old.length ? old : [{ ...menu, key, payload: { sourceMenuId: menu.id } }]);
    setBrowse(false);
    setSearch('');
  }
  async function savePending() {
    if (!view?.editable || view.menus.length || pending.length !== 1) return;
    await mutate(async () => {
      const current = await listSlotMenus(slotId);
      if (!current.editable || current.menus.length) throw new Error('This slot is no longer available for a new menu. Remove its current menu or choose another slot.');
      const item = pending[0];
      await addSlotMenu(slotId, item.payload);
      setPending(old => old.filter(m => m.key !== item.key));
    });
  }
  function validateEditor(input) {
    const item = editing;
    if (item.kind === 'new' && (pending.length || view?.menus.length)) {
      throw new Error('Only one menu is allowed per slot. Remove the current selection first or choose another slot.');
    }
    const sameName = m => nameKey(m.name) === nameKey(input.name);
    const otherPending = pending.filter(m => m.key !== item.key);
    const otherAssigned = (view?.menus || []).filter(m => item.kind !== 'existing' || m.id !== item.menu?.id);
    if ([...otherPending, ...otherAssigned].some(sameName)) {
      throw new Error('A menu with this name is already assigned to this slot. Choose a different name.');
    }
    if (input.saveAsTemplate && (allLibrary.some(sameName) || otherPending.some(m => m.payload?.saveAsTemplate && sameName(m)))) {
      throw new Error('A reusable menu with this name already exists. Choose a different name or save only for this slot.');
    }
    // Preserve stored rich text if the editor only round-tripped it.
    if (item.menu && canonicalContent(item.menu.content) === canonicalContent(input.content)) input = {...input, content:item.menu.content};
    return input;
  }
  async function saveEditor(input) {
    input = validateEditor(input);
    const item = editing;
    if (draft || item.kind !== 'existing') {
      const entry = { ...input, key: item.key || `custom:${crypto.randomUUID()}`, payload: {...item.payload,...input} };
      setPending(old => item.key ? old.map(m=>m.key===item.key?entry:m) : old.length ? old : [entry]);
      setBrowse(false);
      setSearch('');
      setEditing(null); return entry;
    }
    const result = await updateSlotMenu(slotId, item.menu.id, input);
    setEditing(null); if (item.key) setPending(old => old.filter(m => m.key !== item.key));
    setReload(n => n+1); onChanged?.(); return result;
  }
  const editable = view?.editable === true;
  const menuOccupied = Boolean(view?.menus.length || pending.length);
  const browseOpen = browse ?? !menuOccupied;
  const isCurrentMenu = m => [...pending,...(view?.menus || [])].some(x=>nameKey(x.name)===nameKey(m.name) || x.key===`template:${m.id}` || x.sourceMenuId===m.id || x.payload?.sourceMenuId===m.id);
  const visibleLibrary = library.filter(m=>!isCurrentMenu(m) && m.name.toLowerCase().includes(search.toLowerCase()));
  function leave() {
    if (busy || lock.current || editorBusy || confirmation) return;
    if (pending.length) setConfirmation({title:'Discard unsaved menus?', message:'Your selected menus have not been saved. Leave without assigning them?', action:onClose});
    else onClose();
  }
  const dateLabel = slot.date?.split('-').reverse().join('/');
  const editor = editing && <StaffMenuEditor onBusyChange={setEditorBusy} key={editing.key || editing.menu?.id || 'new'} initial={editing.menu} fixedMeal={slot.meal} slotScoped draft={draft || editing.kind !== 'existing'} validateInput={validateEditor} onSave={saveEditor} onCancel={()=>setEditing(null)} drawer/>;
  const selected = <section className="staff-assignment-selected">
        <div className="staff-panel-heading staff-assignment-service-heading">
          <div><h2>Menu for this service</h2><p className="staff-assignment-service-label">{dateLabel} · {mealLabel(slot.meal)} · {slot.startTime}–{slot.endTime}</p></div>
          {!draft && !managementDrawer && <button type="button" className="staff-navigation-back" disabled={busy || Boolean(editing)} onClick={leave}>← Back to schedule</button>}
        </div>
        {!view && !error && <p role="status">Loading menus…</p>}
        {view && <>
        {!draft && pending.length > 0 && <p className="staff-muted">Not assigned yet. Confirm the assignment to save it.</p>}
        {!view.menus.length && !pending.length && <p className="staff-assignment-empty">{editable ? (draft ? "No menu selected. You can continue without one." : "No menu selected.") : "No menu was assigned."}</p>}
        {view.menus.map(m=><div className="staff-menu-list-item staff-menu-stacked" key={m.id}><div className="staff-menu-name"><strong>{m.name}</strong>{m.variant && <small className="staff-menu-variant">Customized for this slot</small>}</div><div className="staff-menu-actions">{editable && <><button type="button" className="staff-menu-action" disabled={busy || Boolean(editing)} onClick={()=>setEditing({kind:'existing',menu:m})}>Edit</button><button type="button" className="staff-menu-action staff-menu-action-delete" disabled={busy || Boolean(editing)} onClick={()=>requestRemove(m)}>Remove</button></>}<MenuPreview onClick={()=>setPreview({...m,meal:slot.meal})}/></div></div>)}
        {pending.map(m=><div className="staff-menu-list-item staff-menu-stacked" key={m.key}><div className="staff-menu-name"><strong>{m.name}</strong>{m.payload?.sourceMenuId && library.some(t=>t.id===m.payload.sourceMenuId && (t.name.trim()!==m.name.trim()||canonicalContent(t.content)!==canonicalContent(m.content))) && <small className="staff-menu-variant">Customized for this slot</small>}</div><div className="staff-menu-actions"><button type="button" className="staff-menu-action" disabled={busy || Boolean(editing)} onClick={()=>setEditing({kind:'pending',menu:m,key:m.key,payload:m.payload})}>Customize</button><button type="button" className="staff-menu-action staff-menu-action-delete" disabled={busy || Boolean(editing)} onClick={()=>{setPending(old=>old.filter(x=>x.key!==m.key));setBrowse(true);setSearch('');}}>Remove</button><MenuPreview onClick={()=>setPreview({...m,meal:slot.meal})}/></div></div>)}
        </>}
      </section>;
  const content = <section className={draft?"staff-assignment-panel staff-wizard-menus":"staff-panel staff-assignment-panel"}>
    {created && <div className="staff-menu-steps"><span>✓ Slot details</span><span className="staff-menu-step-line"/><strong>② Menus</strong><small>Optional</small></div>}
    {created && <Alert variant="success">Slot created and saved. You can add one menu now or later.</Alert>}
    {error && <Alert variant="danger">{error} <button type="button" className="staff-menu-link" disabled={busy} onClick={() => {setError('');setReload(n=>n+1);}}>Retry loading</button></Alert>}
    {view && !editable && <p className="staff-readonly-note"><strong>Read only</strong> · This service has already started. Its menus remain fixed.</p>}
    {view?.menus.length > 1 && <Alert variant={editable ? 'warning' : 'info'}>This service has multiple previously assigned menus. {editable ? 'Remove the extra menus before making another assignment.' : 'Past menus are preserved as recorded.'}</Alert>}
    <div className="staff-assignment-grid">
      {selected}
      {editable && <div className="staff-assignment-sources">
        <button type="button" className="staff-outline-button staff-assignment-browse" aria-controls={browseId} aria-expanded={browseOpen} onClick={()=>setBrowse(!browseOpen)}>{browseOpen ? 'Hide available menus' : 'Browse available menus'}</button>
        <div id={browseId} className="staff-assignment-library" hidden={!browseOpen}>
          {browseOpen && <>
            <div className="staff-assignment-toolbar">
              <div className="staff-assignment-search">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/></svg>
                <input type="search" className="staff-menu-search" aria-label="Search compatible menus" placeholder={`Search ${mealLabel(slot.meal).toLowerCase()} menus…`} value={search} onChange={e=>setSearch(e.target.value)}/>
              </div>
              {!menuOccupied && <button type="button" className="staff-menu-action staff-menu-action-edit staff-assignment-create" disabled={busy || Boolean(editing)} onClick={()=>setEditing({kind:'new'})}>+ Create menu</button>}
            </div>
            {menuOccupied && <p className="staff-assignment-browse-note">Remove the current menu to choose another.</p>}
            {visibleLibrary.length > 0 ? <ul className="staff-assignment-list" aria-label="Available menus">
              {visibleLibrary.map(m=><li className="staff-choice-card staff-assignment-option" key={m.id}>
                <div className="staff-assignment-option-main">
                  <span className="staff-assignment-book" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 5v16M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/></svg></span>
                  <span className="staff-assignment-option-name">{m.name}</span>
                </div>
                {!menuOccupied && <button type="button" className="staff-menu-action staff-menu-add staff-assignment-add" disabled={busy || Boolean(editing)} onClick={()=>pick(m)}>+ Add</button>}
                <MenuPreview menuName={m.name} onClick={()=>setPreview({...m,meal:slot.meal})}/>
              </li>)}
            </ul> : <p className="staff-assignment-no-results">{search.trim() ? 'No matching menus.' : menuOccupied ? 'No other menus available.' : 'No menus available for this meal.'}</p>}
          </>}
        </div>
      </div>}
    </div>
    {!managementDrawer && preview && <MenuPreviewDrawer menu={preview} onClose={()=>setPreview(null)}/>}
    {!managementDrawer && editing && <MenuDrawer title={editing.menu ? "Customize menu" : "Create a menu"} wide busy={editorBusy} onClose={()=>setEditing(null)}>{editor}</MenuDrawer>}
    {!editing && (draft ? <div className="staff-menu-footer staff-wizard-footer"><button type="button" className="staff-navigation-back" onClick={onClose}>← Back</button><button type="button" className="staff-primary-button" disabled={pending.length > 1} onClick={onReview}>{pending.length?'Review slot':'Review without menus'} →</button></div> : editable && <div className="staff-menu-footer staff-assignment-footer"><small>Changes are allowed until the service starts.</small>{pending.length>0 && <button type="button" className="staff-primary-button" disabled={busy || pending.length !== 1 || Boolean(view?.menus.length)} onClick={savePending}>{busy?'Saving…':`Assign ${pending.length} ${pending.length===1?'menu':'menus'}`}</button>}</div>)}
  </section>;
  const confirmDialog = <Modal show={Boolean(confirmation)} onHide={()=>setConfirmation(null)} centered dialogClassName="staff-confirm-modal eh-dialog" backdropClassName="eh-cancel-backdrop"><Modal.Header closeButton><div><p className="eh-dialog-eyebrow">Service planning</p><Modal.Title>{confirmation?.title}</Modal.Title></div></Modal.Header><Modal.Body><p>{confirmation?.message}</p></Modal.Body><Modal.Footer><button type="button" className="staff-outline-button" onClick={()=>setConfirmation(null)}>Cancel</button><button type="button" className="staff-menu-danger" onClick={()=>{const action=confirmation.action;setConfirmation(null);action();}}>Confirm</button></Modal.Footer></Modal>;
  if (!managementDrawer) return <>{content}{confirmDialog}</>;
  return <><MenuDrawer management wide={Boolean(editing)} busy={busy || editorBusy} suspended={Boolean(confirmation)} title={editing ? (editing.menu ? 'Customize menu' : 'Create a menu') : preview ? 'Menu preview' : 'Manage slot menu'} onClose={()=>{if(editing)setEditing(null);else if(preview)setPreview(null);else leave();}}>
    {(editing || preview) && <button type="button" className="staff-navigation-back staff-assignment-return" disabled={editorBusy || busy} onClick={()=>{setEditing(null);setPreview(null);}}>← Back to slot menu</button>}
    {editing ? editor : preview ? <MenuPreviewContent menu={preview}/> : content}
  </MenuDrawer>{confirmDialog}</>;
}

export function SlotMenuSummary({ slot, onOpen, revision, disabled = false }) {
  const [state,setState]=useState(null);
  const [error,setError]=useState('');
  const [retry, setRetry] = useState(0);
  useEffect(()=>{let active=true;setError('');setState(null);listSlotMenus(slot.id).then(v=>{if(active)setState(v);}).catch(e=>{if(active){setState(null);setError(e.message);}});return()=>{active=false;};},[slot.id,revision,retry]);
  return <div className="staff-slot-menu-summary">
    <div className={`staff-slot-menu-content${state && !state.menus.length ? ' is-empty' : ''}`}>
      <span className="staff-slot-menu-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d="M12 5v16M3 4c4-1 7 0 9 2 2-2 5-3 9-2v15c-4-1-7 0-9 2-2-2-5-3-9-2Z"/></svg>
      </span>
      <div className="staff-slot-menu-copy">
        <small className="staff-menu-kicker">{state?.menus.length > 1 ? `Menus · ${state.menus.length}` : 'Menu'}</small>
        {error ? <p className="staff-field-error">{error}</p> : !state ? <p>Loading menus…</p> : state.menus.length ?
          <div className="staff-slot-menu-names">{state.menus.map(m=><span className="staff-slot-menu-tile" key={m.id}>{m.name}{m.variant ? " · Customized" : ""}</span>)}</div> : <p className="staff-muted">No menu yet</p>}
      </div>
    </div>
    {error && <button type="button" className="staff-menu-link" onClick={()=>setRetry(n=>n+1)}>Retry menus</button>}
    {onOpen && !error && <button type="button" className={`staff-slot-menu-action ${state && !state.editable ? 'is-readonly' : ''}`} onClick={()=>onOpen(slot)} disabled={disabled || !state}>{state && !state.editable ? 'View menus · Read only' : state?.menus.length ? 'Manage menus →' : '+ Add menus'}</button>}
  </div>;
}
