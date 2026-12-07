import { Offcanvas } from 'react-bootstrap';
import MenuContent from './MenuContent.jsx';
import { mealLabel } from '../api/slots.js';

export function MenuDrawer({ title, onClose, wide = false, busy = false, children }) {
  return <Offcanvas show placement="end" onHide={()=>{if(!busy)onClose();}} backdrop={wide ? 'static' : true}
    keyboard={!wide && !busy} enforceFocus={!wide} className={`staff-menu-drawer ${wide ? 'is-editor' : ''}`}>
    <Offcanvas.Header closeButton={!busy}>
      <div><p className="staff-drawer-eyebrow">Service planning</p><Offcanvas.Title as="h2">{title}</Offcanvas.Title></div>
    </Offcanvas.Header>
    <Offcanvas.Body><div className="staff-shell staff-drawer-theme">{children}</div></Offcanvas.Body>
  </Offcanvas>;
}

export function MenuPreviewDrawer({ menu, onClose }) {
  return <MenuDrawer title="Menu preview" onClose={onClose}>
    <div className="staff-menu-preview staff-drawer-preview"><div className="staff-menu-paper">
      <svg viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 25 12 5l5 10 5-7 8 17H2Z"/></svg>
      <p className="staff-menu-kicker">EDELWEISS HUT{menu.meal ? ` · ${mealLabel(menu.meal).toUpperCase()}` : ''}</p>
      <h3>{menu.name}</h3><hr/><MenuContent content={menu.content}/>
    </div></div>
  </MenuDrawer>;
}
