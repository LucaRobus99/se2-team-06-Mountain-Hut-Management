import { useId, useEffect, useRef } from 'react';
import { Offcanvas } from 'react-bootstrap';
import MenuContent from './MenuContent.jsx';
import { mealLabel } from '../api/slots.js';

export function MenuDrawer({ title, onClose, wide = false, busy = false, management = false, suspended = false, eyebrow = "Service planning", subtitle, publicMenu = false, children }) {
  const titleId = useId();
  const bodyRef = useRef(null);
  useEffect(() => { if (management && bodyRef.current) bodyRef.current.scrollTop = 0; }, [management, title]);
  return <Offcanvas aria-labelledby={titleId} show placement="end" onHide={()=>{if(!busy && !suspended)onClose();}} backdrop={wide || management ? 'static' : true}
    keyboard={!wide && !busy && !suspended} enforceFocus={!wide && !suspended} className={`staff-menu-drawer ${wide ? 'is-editor' : ''} ${management ? 'is-management' : ''} ${publicMenu ? 'eh-public-menu-drawer' : ''}`}>
    <Offcanvas.Header closeButton={!busy && !suspended}>
      <div><p className="staff-drawer-eyebrow">{eyebrow}</p><Offcanvas.Title as="h2" id={titleId}>{title}</Offcanvas.Title>{subtitle && <div className="eh-meal-menu-context">{subtitle}</div>}</div>
    </Offcanvas.Header>
    <Offcanvas.Body ref={bodyRef}><div className="staff-shell staff-drawer-theme">{children}</div></Offcanvas.Body>
  </Offcanvas>;
}

export function MenuPreviewContent({ menu }) {
  return <div className="staff-menu-preview staff-drawer-preview"><div className="staff-menu-paper">
      <svg viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 25 12 5l5 10 5-7 8 17H2Z"/></svg>
      <p className="staff-menu-kicker">EDELWEISS HUT{menu.meal ? ` · ${mealLabel(menu.meal).toUpperCase()}` : ''}</p>
      <h3>{menu.name}</h3><hr/><MenuContent content={menu.content}/>
    </div></div>;
}

export function MenuPreviewDrawer({ menu, onClose }) {
  return <MenuDrawer title="Menu preview" onClose={onClose}><MenuPreviewContent menu={menu}/></MenuDrawer>;
}
