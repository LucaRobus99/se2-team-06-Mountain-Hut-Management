import { useEffect, useRef, useState } from 'react';
import { Alert, Modal } from 'react-bootstrap';
import { listMenus, listSlotMenus, addSlotMenu, updateSlotMenu, deleteSlotMenu } from '../api/menus.js';
import { menuToHtml, htmlToMenuText } from '../utils/menuContent.js';
import { mealLabel } from '../api/slots.js';
import { MenuDrawer, MenuPreviewDrawer } from './MenuDrawer.jsx';
import { StaffMenuEditor } from './StaffMenuEditor.jsx';
import '../styles/staff-menus.css';

const nameKey = name => name.trim().toLowerCase();
const canonicalContent = content => menuToHtml(htmlToMenuText(content));

function MenuPreview({ onClick }) {
  return <button type="button" className="staff-menu-action staff-menu-preview-button" onClick={onClick}>View menu <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round"/></svg></button>;
}

export default function SlotMenuAssignments({ slot, created = false, onClose, onChanged, draft = false, pendingDraft, onDraftChange, onEditingChange, onReview, initialPending, initialError }) {
  const [view, setView] = useState(null);
  const [allLibrary, setLibrary] = useState([]);
  const library = allLibrary.filter(m => m.meal === slot.meal);
  const [editorBusy, setEditorBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [localPending, setLocalPending] = useState(() => (initialPending || []).map((m,i)=>({...m,key:m.key || `retry:${i}`,content:m.content || m.payload.content})));
  const pending = draft ? pendingDraft : localPending;
  const setPending = draft ? onDraftChange : setLocalPending;
  const [editing, setEditing] = useState(null);
  const [preview, setPreview] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  useEffect(()=>{onEditingChange?.(Boolean(editing)); return ()=>onEditingChange?.(false);},[editing,onEditingChange]);
  const [error, setError] = useState(initialError || '');
  const [notice, setNotice] = useState('');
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
    lock.current = true; setBusy(true); setError(''); setNotice('');
    try { await fn(); } catch (e) { setError(e.message); } finally {
      try { setView(await listSlotMenus(slotId)); onChanged?.(); } catch (e) { setError(old => [old, e.message].filter(Boolean).join(' ')); }
      lock.current = false; setBusy(false);
    }
  }
  function requestRemove(menu) {
    setConfirmation({title:'Remove menu?', message:`Remove ${menu.name} from this service only? Other services remain unchanged.`, action:()=>mutate(async()=>{await deleteSlotMenu(slotId,menu.id);setNotice('Menu removed.');})});
  }
  function pick(menu) {
    const key = `template:${menu.id}`;
    if ([...pending, ...(view?.menus || [])].some(m => nameKey(m.name) === nameKey(menu.name) || m.key === key || m.sourceMenuId === menu.id || m.payload?.sourceMenuId === menu.id)) return;
    setPending(old => [...old, { ...menu, key, payload: { sourceMenuId: menu.id } }]);
  }
  async function savePending() {
    await mutate(async () => {
      let count = 0;
      try {
        for (const item of pending) {
          await addSlotMenu(slotId, item.payload);
          setPending(old => old.filter(m => m.key !== item.key)); count++;
        }
        setNotice(`${count} menu${count === 1 ? '' : 's'} assigned successfully.`);
      } catch (e) { throw new Error(`${count ? `${count} saved. ` : ''}${e.message} Remaining selections were kept.`); }
    });
  }
  function validateEditor(input) {
    const item = editing;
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
      setPending(old => item.key ? old.map(m=>m.key===item.key?entry:m) : [...old,entry]);
      setEditing(null); return entry;
    }
    const result = await updateSlotMenu(slotId, item.menu.id, input);
    setEditing(null); if (item.key) setPending(old => old.filter(m => m.key !== item.key));
    setNotice('Menu saved for this service.'); setReload(n => n+1); onChanged?.(); return result;
  }
  const editable = view?.editable === true;
  function leave() {
    if (pending.length) setConfirmation({title:'Discard unsaved menus?', message:'Your selected menus have not been saved. Leave without assigning them?', action:onClose});
    else onClose();
  }
  const dateLabel = slot.date?.split('-').reverse().join('/');
  return <section className={draft?"staff-assignment-panel staff-wizard-menus":"staff-panel staff-assignment-panel"}>
    {created && <div className="staff-menu-steps"><span>✓ Slot details</span><span className="staff-menu-step-line"/><strong>② Menus</strong><small>Optional</small></div>}
    <div className="staff-panel-heading"><div><h2>{draft || created ? 'Menus for this service' : 'Manage slot menus'}</h2><p className="staff-assignment-service-label">{dateLabel} · {mealLabel(slot.meal)} · {slot.startTime}–{slot.endTime}</p></div>{!draft && <button type="button" className="staff-navigation-back" disabled={busy || Boolean(editing)} onClick={leave}>← Back to schedule</button>}</div>
    {draft && <p className="staff-menu-step-intro">Choose menus now or add them later, before the service starts. </p>}
    {created && <Alert variant="success">Slot created and saved. You can add menus now or later.</Alert>}
    {error && <Alert variant="danger">{error} <button type="button" className="staff-menu-link" disabled={busy} onClick={() => {setError('');setReload(n=>n+1);}}>Retry loading</button></Alert>}
    {notice && <Alert variant="success">{notice}</Alert>}
    {!view && !error && <p role="status">Loading menus…</p>}
    {view && !editable && <p className="staff-readonly-note"><strong>Read only</strong> · This service has already started. Its menus remain fixed.</p>}
    {view && <div className="staff-assignment-grid">
      {editable && <div className="staff-assignment-sources">
        <div className="staff-assignment-heading"><h3>Available menus</h3><button type="button" className="staff-menu-action staff-menu-action-edit" disabled={busy || Boolean(editing)} onClick={()=>setEditing({kind:'new'})}>+ Create menu</button></div>
        <input className="staff-menu-search" aria-label="Search compatible menus" placeholder={`Search ${mealLabel(slot.meal).toLowerCase()} menus…`} value={search} onChange={e=>setSearch(e.target.value)}/>
        {library.filter(m=>m.name.toLowerCase().includes(search.toLowerCase())).map(m=>{
          const added = [...pending,...view.menus].some(x=>nameKey(x.name)===nameKey(m.name) || x.key===`template:${m.id}` || x.sourceMenuId===m.id || x.payload?.sourceMenuId===m.id);
          return <div className="staff-menu-list-item staff-choice-card" key={m.id}>
            <div className="staff-choice-heading"><strong>{m.name}</strong><div className="staff-choice-actions"><MenuPreview onClick={()=>setPreview({...m,meal:slot.meal})}/><button type="button" className={`staff-primary-button ${added?'is-added':'staff-menu-add'}`} disabled={busy || Boolean(editing) || added} onClick={()=>pick(m)}>{added?'✓ Added':'+ Add'}</button></div></div>
          </div>;
        })}
        {!library.some(m=>m.name.toLowerCase().includes(search.toLowerCase())) && <p className="staff-muted">No matching menus.</p>}

      </div>}
      <div className="staff-assignment-selected"><div className="staff-selected-heading"><h3>Menus for this slot</h3><span>{view.menus.length + pending.length}</span></div>
        {!view.menus.length && !pending.length && <div className="staff-menu-info">No menus yet. {editable ? 'Add one now or return later.' : 'No menu was assigned.'}</div>}
        {view.menus.map(m=><div className="staff-menu-list-item staff-menu-stacked" key={m.id}><div className="staff-menu-name"><strong>{m.name}</strong>{m.variant && <small className="staff-menu-variant">Customized for this slot</small>}</div><div className="staff-menu-actions"><MenuPreview onClick={()=>setPreview({...m,meal:slot.meal})}/>{editable && <><button type="button" className="staff-menu-action" disabled={busy || Boolean(editing)} onClick={()=>setEditing({kind:'existing',menu:m})}>Edit</button><button type="button" className="staff-menu-action staff-menu-action-delete" disabled={busy || Boolean(editing)} onClick={()=>requestRemove(m)}>Remove</button></>}</div></div>)}
        {pending.map(m=><div className="staff-menu-list-item staff-menu-stacked" key={m.key}><div className="staff-menu-name"><strong>{m.name}</strong>{m.payload?.sourceMenuId && library.some(t=>t.id===m.payload.sourceMenuId && (t.name.trim()!==m.name.trim()||canonicalContent(t.content)!==canonicalContent(m.content))) && <small className="staff-menu-variant">Customized for this slot</small>}</div><div className="staff-menu-actions"><MenuPreview onClick={()=>setPreview({...m,meal:slot.meal})}/><button type="button" className="staff-menu-action" disabled={busy || Boolean(editing)} onClick={()=>setEditing({kind:'pending',menu:m,key:m.key,payload:m.payload})}>Customize</button><button type="button" className="staff-menu-action staff-menu-action-delete" disabled={busy || Boolean(editing)} onClick={()=>setPending(old=>old.filter(x=>x.key!==m.key))}>Remove</button></div></div>)}
      </div>
    </div>}
    {preview && <MenuPreviewDrawer menu={preview} onClose={()=>setPreview(null)}/>}
    {editing && <MenuDrawer title={editing.menu ? "Customize menu" : "Create a menu"} wide busy={editorBusy} onClose={()=>setEditing(null)}><StaffMenuEditor onBusyChange={setEditorBusy} key={editing.key || editing.menu?.id || 'new'} initial={editing.menu} fixedMeal={slot.meal} slotScoped draft={draft || editing.kind !== 'existing'} validateInput={validateEditor} onSave={saveEditor} onCancel={()=>setEditing(null)} drawer/> </MenuDrawer>}
    {!editing && (draft ? <div className="staff-menu-footer staff-wizard-footer"><button type="button" className="staff-navigation-back" onClick={onClose}>← Back</button><button type="button" className="staff-primary-button" onClick={onReview}>{pending.length?'Review slot':'Review without menus'} →</button></div> : editable && <div className="staff-menu-footer staff-assignment-footer"><small>Changes are allowed until the service starts.</small>{pending.length>0 && <button type="button" className="staff-primary-button" disabled={busy} onClick={savePending}>{busy?'Saving…':`Assign ${pending.length} ${pending.length===1?'menu':'menus'}`}</button>}</div>)}
    <Modal show={Boolean(confirmation)} onHide={()=>setConfirmation(null)} centered dialogClassName="staff-confirm-modal eh-dialog" backdropClassName="eh-cancel-backdrop"><Modal.Header closeButton><div><p className="eh-dialog-eyebrow">Service planning</p><Modal.Title>{confirmation?.title}</Modal.Title></div></Modal.Header><Modal.Body><p>{confirmation?.message}</p></Modal.Body><Modal.Footer><button type="button" className="staff-outline-button" onClick={()=>setConfirmation(null)}>Cancel</button><button type="button" className="staff-menu-danger" onClick={()=>{const action=confirmation.action;setConfirmation(null);action();}}>Confirm</button></Modal.Footer></Modal>
  </section>;
}

export function SlotMenuSummary({ slot, onOpen, revision, disabled = false }) {
  const [state,setState]=useState(null);
  const [error,setError]=useState('');
  const [retry, setRetry] = useState(0);
  useEffect(()=>{let active=true;setError('');setState(null);listSlotMenus(slot.id).then(v=>{if(active)setState(v);}).catch(e=>{if(active){setState(null);setError(e.message);}});return()=>{active=false;};},[slot.id,revision,retry]);
  return <div className="staff-slot-menu-summary">
    <small className="staff-menu-kicker">{state ? `MENUS · ${state.menus.length}` : 'MENUS'}</small>
    {error ? <><p className="staff-field-error">{error}</p><button type="button" className="staff-menu-link" onClick={()=>setRetry(n=>n+1)}>Retry menus</button></> : !state ? <p>Loading menus…</p> : state.menus.length ?
      <div className="staff-slot-tables">{state.menus.map(m=><span key={m.id}>{m.name}{m.variant ? " · Customized" : ""}</span>)}</div> : <p className="staff-muted">No menu yet</p>}
    {onOpen && !error && <button type="button" className={`staff-slot-menu-action ${state && !state.editable ? 'is-readonly' : ''}`} onClick={()=>onOpen(slot)} disabled={disabled || !state}>{state && !state.editable ? 'View menus · Read only' : state?.menus.length ? 'Manage menus →' : '+ Add menus'}</button>}
  </div>;
}
