import { useEffect, useRef, useState } from 'react';
import { Alert, Modal } from 'react-bootstrap';
import { listMenus, deleteMenu, updateMenu, listSlotMenus, addSlotMenu } from '../api/menus.js';
import { listStaffSlots, mealLabel, todayInHut } from '../api/slots.js';
import { StaffMenuEditor } from '../components/StaffMenuEditor.jsx';
import { MenuDrawer, MenuPreviewDrawer } from '../components/MenuDrawer.jsx';
import StaffDatePicker from '../components/StaffDatePicker.jsx';
import StaffSelect from '../components/StaffSelect.jsx';
import '../styles/staff-menus.css';

function MenuIcon({ name }) {
  const paths = {
    create: <><path d="M4 5h10a2 2 0 0 1 2 2v3M4 5v14a2 2 0 0 0 2 2h7M8 5v16M11 9h2M11 13h2"/><circle cx="18" cy="16" r="5"/><path d="M18 13.5v5m-2.5-2.5h5"/></>,
    library: <><rect x="3" y="4" width="6" height="16" rx="1.5"/><rect x="9" y="4" width="6" height="16" rx="1.5"/><rect x="15" y="4" width="6" height="16" rx="1.5"/><path d="M5 8h2m4 0h2m4 0h2"/></>,
    edit: <><path d="m14 5 5 5M4 20l5-1L20 8a2 2 0 0 0-5-5L4 14z"/></>,
    delete: <><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></>,
    chevron: <path d="m9 5 7 7-7 7"/>,
    arrow: <path d="M5 12h14m-6-6 6 6-6 6"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function AssignTemplate({ menu, onClose }) {
  const [date,setDate]=useState(todayInHut);
  const [slots,setSlots]=useState([]);
  const [selected,setSelected]=useState([]);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const lock=useRef(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{let active=true;setLoading(true);setSlots([]);setSelected([]);setError('');listStaffSlots(date).then(data=>Promise.all(data.slots.filter(s=>s.meal===menu.meal).map(s=>listSlotMenus(s.id)))).then(rows=>{if(active)setSlots(rows);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[date,menu.id,menu.meal,refresh]);
  async function save(){
    if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');let count=0;
    try {for(const id of selected){const current=await listSlotMenus(id);if(!current.editable||current.menus.length)throw new Error("This service already has a menu or has started. Choose an empty future slot.");await addSlotMenu(id,{sourceMenuId:menu.id});count++;setSelected(old=>old.filter(x=>x!==id));}setNotice(`Menu assigned to ${count} service${count===1?'':'s'}.`);}
    catch(e){setError(`${count ? `${count} saved. ` : ''}${e.message}`);}
    finally {try {const rows=await Promise.all(slots.map(s=>listSlotMenus(s.slotId)));setSlots(rows);setSelected(old=>old.filter(id=>rows.some(s=>s.slotId===id && s.editable && !s.menus.length)));}catch(e){setError(old=>[old,e.message].filter(Boolean).join(' '));}lock.current=false;setBusy(false);}
  }
  return <Modal show onHide={()=>!busy&&onClose()} centered scrollable backdrop="static" keyboard={!busy} dialogClassName="staff-confirm-modal eh-dialog staff-menu-assign-dialog" backdropClassName="eh-cancel-backdrop">
    <Modal.Header closeButton={!busy}><div><p className="eh-dialog-eyebrow">Service planning</p><Modal.Title as="h2">Assign to slots</Modal.Title></div></Modal.Header>
    <Modal.Body>
      <div className="staff-assign-intro"><span className="staff-assign-intro-icon"><MenuIcon name="library"/></span><div><span className="staff-menu-kicker">{mealLabel(menu.meal).toUpperCase()}</span><h3 className="staff-menu-dialog-name">{menu.name}</h3><p>Each selected empty service receives an independent copy. Only one menu per slot.</p></div></div>
      <div className="staff-assign-date"><label htmlFor="assign-template-date">Service date</label><StaffDatePicker id="assign-template-date" ariaLabel="Choose service date" value={date} onChange={v=>{setDate(v);setNotice('');}} min={todayInHut()} disabled={busy}/><small className="staff-assign-rule">Menus can be assigned or changed only before the service starts.</small></div>
      {loading&&<p role="status" className="staff-assign-empty">Loading services…</p>}{error&&<Alert variant="danger">{error} <button type="button" className="staff-menu-link" disabled={busy} onClick={()=>setRefresh(n=>n+1)}>Retry</button></Alert>}{notice&&<Alert variant="success">{notice}</Alert>}
      {!loading&&!error&&!slots.length&&<div className="staff-assign-empty"><MenuIcon name="calendar"/><strong>No compatible services</strong><span>Choose another date to assign this menu.</span></div>}
      {!!slots.length&&<div className="staff-assign-section-heading"><strong>Select services</strong><span>{selected.length} selected</span></div>}
      <div className="staff-menu-picker-list">{slots.map(s=>{const assigned=s.menus.some(m=>m.sourceMenuId===menu.id || m.name.trim().toLowerCase()===menu.name.trim().toLowerCase());const occupied=s.menus.length>0;const checked=selected.includes(s.slotId)&&!occupied&&s.editable;return <label className={`staff-menu-pick ${checked?'is-selected':''} ${!s.editable||occupied?'is-unavailable':''}`} key={s.slotId}><input type="checkbox" disabled={busy||!s.editable||occupied} checked={checked} onChange={e=>setSelected(old=>e.target.checked?[...old,s.slotId]:old.filter(x=>x!==s.slotId))}/><span className="staff-assign-service"><strong>{s.startTime} – {s.endTime}</strong><small>{!s.editable?'Read only · service started':assigned?'Already assigned':occupied?'Another menu is assigned · choose another slot':'No menu assigned'}</small></span>{checked&&<span className="staff-assign-check"><MenuIcon name="check"/></span>}</label>;})}</div>
    </Modal.Body><Modal.Footer><span className="staff-assign-footer-count">{selected.length} service{selected.length===1?'':'s'} selected</span><button className="staff-outline-button" disabled={busy} onClick={onClose}>Close</button><button className="staff-primary-button" disabled={busy||loading||!selected.length} onClick={save}>{busy?'Saving…':'Confirm assignment'}<MenuIcon name="arrow"/></button></Modal.Footer>
  </Modal>;
}

export default function StaffMenusPage(){
  const [tab,setTab]=useState('create');const [editorBusy,setEditorBusy]=useState(false);const [menus,setMenus]=useState([]);const [search,setSearch]=useState('');const [meal,setMeal]=useState('');const [expanded,setExpanded]=useState(null);const [editing,setEditing]=useState(null);const [remove,setRemove]=useState(null);const [assign,setAssign]=useState(null);const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [notice,setNotice]=useState('');const [loading,setLoading]=useState(false);const [revision,setRevision]=useState(0);const lock=useRef(false);
  useEffect(()=>{if(tab!=='library')return;let active=true;setLoading(true);setError('');listMenus().then(rows=>{if(active)setMenus(rows);}).catch(e=>{if(active)setError(e.message);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[tab,revision]);
  async function confirmDelete(){if(lock.current)return;lock.current=true;setBusy(true);setError('');try{await deleteMenu(remove.id);setNotice(`${remove.name} was removed from the library.`);setRemove(null);setRevision(n=>n+1);}catch(e){setError(e.message);}finally{lock.current=false;setBusy(false);}}
  const filtered=menus.filter(m=>(!meal||m.meal===meal)&&m.name.toLowerCase().includes(search.toLowerCase()));
  return <div className="staff-page staff-menus-page"><header className="staff-page-heading"><div><p className="staff-eyebrow">Service planning</p><h1>Menu management</h1><p>Create and organize menus for your hut’s services.</p></div></header>
    <div className="staff-slot-operations staff-menu-operations">{[['create','Create a menu','Compose a reusable menu.'],['library','Menu library','Manage and assign saved menus.']].map(([id,title,description])=><button type="button" key={id} className={`staff-operation-card ${tab===id?'is-selected':''}`} aria-pressed={tab===id} aria-expanded={tab===id} disabled={editorBusy || busy} onClick={()=>{setEditing(null);setTab(current=>current===id?null:id);setNotice('');}}><span className="staff-operation-icon" aria-hidden="true"><MenuIcon name={id}/></span><span className="staff-operation-copy"><strong>{title}</strong><small>{description}</small></span><span className="staff-operation-arrow" aria-hidden="true"><MenuIcon name="chevron"/></span></button>)}</div>
    {notice&&<Alert variant="success">{notice}</Alert>}
    {tab==='create'?<StaffMenuEditor onBusyChange={setEditorBusy}/>:tab==='library'?<section className="staff-panel"><div className="staff-panel-heading"><div><h2>Your menu library</h2><p>Browse, adapt or assign your reusable menus.</p></div><span className="staff-menu-kicker">{menus.length} MENUS</span></div>
    <div className="staff-menu-fields staff-menu-filters"><input aria-label="Search menus" placeholder="Search menus…" value={search} onChange={e=>setSearch(e.target.value)}/><StaffSelect id="menu-library-meal" value={meal} onChange={setMeal} options={[{value:'',label:'All meals'},...['breakfast','lunch','aperitivo','dinner'].map(value=>({value,label:mealLabel(value)}))]} placeholder="All meals"/></div>
    {loading&&<p role="status">Loading menus…</p>}{error&&!remove&&<Alert variant="danger">{error} <button className="staff-menu-link" onClick={()=>setRevision(n=>n+1)}>Retry</button></Alert>}{!loading&&!error&&!filtered.length&&<div className="staff-empty"><h3>No matching menus</h3><p>Create a menu or change your filters.</p></div>}
    <div className="staff-menu-library-list">{filtered.map(m=><article className="staff-menu-library-card" key={m.id}><div className="staff-menu-library-top"><div><span className="staff-menu-kicker">{mealLabel(m.meal).toUpperCase()}</span><h3>{m.name}</h3></div><div className="staff-menu-actions"><button className="staff-menu-action staff-menu-action-edit" onClick={()=>{setEditing(m);}}><MenuIcon name="edit"/> Edit</button><button className="staff-menu-action staff-menu-action-delete" onClick={()=>{setError('');setRemove(m);}}><MenuIcon name="delete"/> Delete</button></div></div><div className="staff-menu-library-actions"><button className="staff-menu-action staff-menu-toggle" aria-haspopup="dialog" onClick={()=>setExpanded(m.id)}>{'View menu'}<MenuIcon name="chevron"/></button><button className="staff-primary-button staff-menu-assign-button" onClick={()=>setAssign(m)}>Assign to slots <MenuIcon name="arrow"/></button></div></article>)}</div></section>:null}
    {expanded!==null&&menus.some(m=>m.id===expanded)&&<MenuPreviewDrawer menu={menus.find(m=>m.id===expanded)} onClose={()=>setExpanded(null)}/>}
    {editing&&<MenuDrawer title="Edit reusable menu" wide busy={editorBusy} onClose={()=>setEditing(null)}><StaffMenuEditor drawer onBusyChange={setEditorBusy} key={editing.id} initial={editing} onCancel={()=>setEditing(null)} onSave={async input=>{const result=await updateMenu(editing.id,{name:input.name,content:input.content});setEditing(null);setRevision(n=>n+1);setNotice("Template updated. Assigned slot menus are unchanged.");return result;}}/></MenuDrawer>}
    {assign&&<AssignTemplate menu={assign} onClose={()=>setAssign(null)}/>}
    <Modal show={Boolean(remove)} onHide={()=>!busy&&setRemove(null)} centered backdrop="static" keyboard={!busy} dialogClassName="staff-confirm-modal eh-dialog" backdropClassName="eh-cancel-backdrop"><Modal.Header closeButton={!busy}><div><p className="eh-dialog-eyebrow">Service planning</p><Modal.Title as="h2">Delete menu template</Modal.Title></div></Modal.Header><Modal.Body><p>Remove <strong>{remove?.name}</strong> from the library?</p><p className="staff-muted">Existing slot menus, including past services, will remain unchanged.</p>{error&&<Alert variant="danger">{error}</Alert>}</Modal.Body><Modal.Footer><button className="staff-outline-button" disabled={busy} onClick={()=>setRemove(null)}>Cancel</button><button className="staff-menu-danger" disabled={busy} onClick={confirmDelete}>{busy?'Deleting…':'Delete template'}</button></Modal.Footer></Modal>
  </div>;
}
