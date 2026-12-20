import { useEffect, useRef, useState } from 'react';
import { Alert, Modal } from 'react-bootstrap';
import StaffSelect from './StaffSelect.jsx';
import MenuContent from './MenuContent.jsx';
import { createMenu, updateMenu, listMenus } from '../api/menus.js';
import { mealLabel } from '../api/slots.js';
import { menuToHtml, htmlToMenuText } from '../utils/menuContent.js';
import '../styles/staff-menus.css';

const meals = ['breakfast', 'lunch', 'aperitivo', 'dinner'].map(value => ({ value, label: mealLabel(value) }));
const tools = [ ['Bold', 'B', '**'], ['Italic', 'I', '*'], ['Bullet list', '• ≡', '- '], ['Sub-item (nested list)', 'Sub-item', '  - '] ];

const menuExample = `// Add a course heading, list the dishes and leave a blank line between courses.
**STARTERS**
- Cured meat selection — €12.00
  - *Speck, salami and mountain cheese*
- Rustic bruschetta — €8.00
  - *Toasted bread, cherry tomatoes and basil*

**FIRST COURSES**
- Polenta concia with venison stew — €18.00
  - *Slow-cooked venison, melted alpine cheese and butter*
- Porcini risotto — €15.00
  - *Carnaroli rice, porcini mushrooms and parsley*

**MAIN COURSES**
- Braised beef cheek — €20.00
  - *Red wine jus and rosemary potatoes*
- Grilled sausage trio — €17.00
  - *Homemade sausages with mustard sauce*

**SIDE DISHES**
- Seasonal vegetables — €5.00
- French fries — €5.00

**DESSERTS**
- Apple strudel — €6.00
  - *Served warm with vanilla cream*`;

export function StaffMenuEditor({ initial = null, fixedMeal = null, onSave, onCancel, slotScoped = false, draft = false, drawer = false, validateInput, onBusyChange }) {
  const [name, setName] = useState(initial?.name || '');
  const [meal, setMeal] = useState(fixedMeal || initial?.meal || '');
  const [text, setText] = useState(initial ? htmlToMenuText(initial.content) : '');
  const [mode, setMode] = useState(drawer ? 'editor' : 'both');
  const [guide, setGuide] = useState(false);
  const [error, setError] = useState('');
  const [serverFields, setServerFields] = useState({});
  const [saved, setSaved] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveAsTemplate, setSaveAsTemplate] = useState(Boolean(initial?.saveAsTemplate));
  const lock = useRef(false);
  const editor = useRef(null);
  const html = menuToHtml(text);
  const [libraryCheck, setLibraryCheck] = useState({ menus: null, error: '' });
  const [libraryRevision, setLibraryRevision] = useState(0);
  useEffect(() => {
    if (slotScoped) return;
    let active = true;
    setLibraryCheck({ menus: null, error: '' });
    listMenus().then(menus => { if (active) setLibraryCheck({ menus, error: '' }); })
      .catch(err => { if (active) setLibraryCheck({ menus: null, error: err.message || 'Unable to verify menu names.' }); });
    return () => { active = false; };
  }, [slotScoped, libraryRevision]);
  let nameError = !name.trim() ? 'Enter a menu name.' : name.trim().length > 100 ? 'Use at most 100 characters.' : serverFields.name || '';
  const mealError = !meal ? 'Choose a meal.' : serverFields.meal || '';
  const contentError = !html ? 'Write the menu content.' : html.length > 20000 ? 'Menu content cannot exceed 20,000 characters.' : serverFields.content || '';
  let validationMessage = '';
  if (name.trim() && slotScoped) {
    try { validateInput?.({ name: name.trim(), content: html, saveAsTemplate }); }
    catch (err) {
      if (/^A (?:reusable )?menu with this name/.test(err.message)) nameError = err.message;
      else validationMessage = err.message;
    }
  } else if (!slotScoped && name.trim() && libraryCheck.menus?.some(m => m.id !== initial?.id && m.name.trim().toLowerCase() === name.trim().toLowerCase())) {
    nameError = 'A reusable menu with this name already exists. Choose a different name.';
  }
  const libraryPending = !slotScoped && !libraryCheck.menus && !libraryCheck.error;
  const cannotReview = Boolean(nameError || mealError || contentError || validationMessage || libraryPending || (!slotScoped && libraryCheck.error));

  const visibleNameError = saved ? '' : nameError;
  const visibleMealError = saved ? '' : mealError;
  const visibleContentError = saved ? '' : contentError;

  function clearField(field) {
    setServerFields(previous => ({ ...previous, [field]: '' }));
    setError('');
    setSaved('');
  }

  function reportError(err) {
    const fields = {};
    const other = [];
    for (const detail of err.details || []) {
      if (!detail.message) continue;
      const field = detail.field === 'mealId' || detail.field === 'mealType' ? 'meal' : detail.field;
      if (['name', 'meal', 'content'].includes(field)) fields[field] ||= detail.message;
      else other.push(detail.message);
    }
    if (err.code === 'MENU_CONFLICT' || /^A (?:reusable )?menu with this name/.test(err.message || '')) fields.name ||= err.message;
    if (Object.keys(fields).length) {
      setServerFields(fields);
      if (fields.content) setMode(drawer ? 'editor' : 'both');
      setConfirm(false);
    }
    setError(other.length ? [...new Set([err.message, ...other].filter(Boolean))].join(' ') : Object.keys(fields).length ? '' : err.message || 'Unable to save the menu.');
  }

  function format(marker) {
    const field = editor.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end } = field;
    const selected = text.slice(start, end);
    let from = start, to = end, replacement;
    if (marker === '*' || marker === '**') {
      replacement = marker + (selected || 'text') + marker;
    } else {
      from = text.lastIndexOf('\n', start - 1) + 1;
      const next = text.indexOf('\n', end);
      to = next === -1 ? text.length : next;
      replacement = text.slice(from, to).split('\n').map(line => marker + line.replace(/^\s*(?:[-*]|\d+\.)\s+/, '')).join('\n');
    }
    setText(text.slice(0, from) + replacement + text.slice(to));
    clearField('content');
    requestAnimationFrame(() => { field.focus(); field.setSelectionRange(from, from + replacement.length); });
  }
  async function review(event) {
    event.preventDefault();
    if (lock.current || cannotReview) return;
    setError(''); setSaved('');
    try {
      if (slotScoped) validateInput?.({ name:name.trim(), content:html, saveAsTemplate });
      else {
        lock.current = true; setBusy(true); onBusyChange?.(true);
        const existing = await listMenus();
        if (existing.some(m => m.id !== initial?.id && m.name.trim().toLowerCase() === name.trim().toLowerCase())) {
          throw new Error('A reusable menu with this name already exists. Choose a different name.');
        }
      }
    } catch (err) { reportError(err); return; }
    finally { lock.current = false; setBusy(false); onBusyChange?.(false); }
    if (draft) { await save(); return; }
    setConfirm(true);
  }
  async function save() {
    if (lock.current) return;
    lock.current = true; setBusy(true); onBusyChange?.(true); setError('');
    try {
      const input = { name: name.trim(), content: html };
      const result = onSave ? await onSave({ ...input, ...(slotScoped ? { saveAsTemplate } : { meal }) }) : initial ? await updateMenu(initial.id, input) : await createMenu({ ...input, meal });
      setSaved(`${result?.name || name} was saved successfully.`);
      setConfirm(false); if (!slotScoped) setLibraryRevision(n => n + 1); if (!initial && !fixedMeal) { setName(''); setMeal(''); setText(''); }
    } catch (err) {
      reportError(err);
    } finally { lock.current = false; setBusy(false); onBusyChange?.(false); }
  }
  return <div className={`staff-menu-editor-host ${slotScoped ? 'is-slot-editor' : ''} ${drawer ? 'is-drawer-editor' : ''}`}>
    <section className="staff-panel">
      <div className="staff-panel-heading"><div><h2>{initial ? "Edit menu" : "Create a new menu"}</h2>{slotScoped && <p>Changes apply to this slot only.</p>}</div></div>
      {saved && <Alert variant="success">{saved}</Alert>}
      <form onSubmit={review} noValidate>
        <div className="staff-menu-fields">
          <div className="staff-field"><label htmlFor="menu-name">Menu name</label><input id="menu-name" disabled={busy} value={name} onChange={e => { setName(e.target.value); clearField('name'); }} maxLength={100} placeholder="e.g. Traditional Alpine Menu" required aria-invalid={Boolean(visibleNameError)} aria-describedby={visibleNameError ? "menu-name-error" : undefined}/>{visibleNameError && <p id="menu-name-error" className="staff-field-error" role="status">{visibleNameError}</p>}</div>
          <div className="staff-field"><label htmlFor="menu-meal">Meal</label><StaffSelect id="menu-meal" value={meal} onChange={value => { setMeal(value); clearField('meal'); }} options={meals} disabled={busy || Boolean(initial || fixedMeal)} placeholder="Choose a meal" invalid={Boolean(visibleMealError)} describedBy={visibleMealError ? "menu-meal-error" : undefined}/>{visibleMealError && <p id="menu-meal-error" className="staff-field-error" role="status">{visibleMealError}</p>}</div>
        </div>
        <div className="staff-menu-editor-heading"><h3>Menu content</h3><div className="staff-menu-tabs" aria-label="Editor view">{['editor', 'both', 'preview'].map(view => <button key={view} type="button" aria-pressed={mode === view} onClick={() => setMode(view)}>{view[0].toUpperCase()+view.slice(1)}</button>)}</div></div>
        <div className={`staff-menu-workspace ${mode === 'both' ? 'is-split' : ''}`}>
          {mode !== 'preview' && <div className="staff-menu-content-field"><div className="staff-menu-editor">
            <div className="staff-menu-toolbar" role="group" aria-label="Text formatting">
              {tools.map(([label, symbol, marker]) => <button key={label} type="button" title={label} aria-label={label} onMouseDown={e => e.preventDefault()} onClick={() => format(marker)}>{symbol}</button>)}
              <button type="button" className="staff-menu-help" title="Formatting guide" aria-label="Formatting guide" aria-expanded={guide} aria-controls="menu-formatting-guide" onClick={() => setGuide(value => !value)}><span aria-hidden="true">?</span></button>
            </div>
            {guide && <section id="menu-formatting-guide" className="staff-menu-guide" aria-label="Formatting guide">
              <h4>How to write your menu</h4>
              <p>Give each course a heading, add the dishes and write ingredients or variations underneath. Leave a blank line between courses.</p>
              <dl>
                <div><dt>Course heading</dt><dd><code>**STARTERS**</code><span>Use bold uppercase headings.</span></dd></div>
                <div><dt>Dish name</dt><dd><code>- Cured meat selection — €12.00</code><span>Use one bullet per dish; bullets are hidden in the menu.</span></dd></div>
                <div><dt>Ingredients or notes</dt><dd><code>{'  - *Speck, salami and mountain cheese*'}</code><span>Use Sub-item and Italic to keep details close to the dish.</span></dd></div>
                <div><dt>Editing comment</dt><dd><code>{'// Your note'}</code><span>Comments stay in the editor and are not saved to the menu.</span></dd></div>
              </dl>
            </section>}
            <textarea ref={editor} disabled={busy} aria-label="Menu content" value={text} onChange={e => { setText(e.target.value); clearField('content'); }} aria-invalid={Boolean(visibleContentError)} aria-describedby={visibleContentError ? 'menu-content-error' : undefined} placeholder="Write your menu or insert an example to get started…" />
            <div className="staff-menu-editor-footer">
              <small>{text.length} characters</small>
              <button type="button" className="staff-menu-example" onClick={() => { setText(current => current.trim() ? current.trimEnd() + '\n\n' + menuExample : menuExample); clearField('content'); }}>+ Insert example</button>
            </div>
          </div>{visibleContentError && <p id="menu-content-error" className="staff-field-error" role="status">{visibleContentError}</p>}</div>}
          {mode !== 'editor' && <div className="staff-menu-preview"><div className="staff-menu-paper"><svg viewBox="0 0 32 28" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M2 25 12 5l5 10 5-7 8 17H2Z"/></svg><p className="staff-menu-kicker">EDELWEISS HUT{meal ? ` · ${mealLabel(meal).toUpperCase()}` : ''}</p><h3>{name.trim() || 'Untitled menu'}</h3><hr/>{html ? <MenuContent content={html}/> : <p className="staff-menu-empty">Your formatted menu will appear here.</p>}</div></div>}
        </div>
        {mode === 'preview' && visibleContentError && <p id="menu-content-error" className="staff-field-error" role="status">{visibleContentError}</p>}
        {validationMessage && !confirm && <p className="staff-field-error staff-menu-validation" role="status">{validationMessage}</p>}
        {libraryPending && <p role="status" className="staff-hint">Checking menu names…</p>}
        {!slotScoped && libraryCheck.error && <Alert variant="danger">{libraryCheck.error} <button type="button" className="staff-outline-button" onClick={() => setLibraryRevision(n => n + 1)}>Retry</button></Alert>}
        {error && !confirm && ![visibleNameError, visibleMealError, visibleContentError, validationMessage].includes(error) && <Alert variant="danger" className="mt-3">{error}</Alert>}
        {slotScoped ? <div className="staff-slot-editor-footer">
          <label className={`staff-save-template-option ${saveAsTemplate ? "is-selected" : ""}`}><input type="checkbox" checked={saveAsTemplate} onChange={e=>{setSaveAsTemplate(e.target.checked);clearField('name');}} aria-describedby="menu-save-template-hint"/><strong>Also save as a reusable menu</strong><small id="menu-save-template-hint">Keep a copy in the menu library for future services.</small></label>
          <div className="staff-slot-editor-actions"><div>{onCancel && <button type="button" className="staff-navigation-back" disabled={busy} onClick={onCancel}>Cancel</button>}<button type="submit" className="staff-primary-button" disabled={busy || cannotReview}>{draft ? 'Use this menu' : 'Save changes'} <span aria-hidden="true">→</span></button></div></div>
        </div> : <div className="staff-menu-footer"><small>{slotScoped ? "Other services remain unchanged." : "Saved menus can be assigned to service slots."}</small>{slotScoped && <label><input type="checkbox" checked={saveAsTemplate} onChange={e => { setSaveAsTemplate(e.target.checked); setError(''); }}/> Also save as a new reusable menu</label>}{onCancel && <button type="button" className="staff-navigation-back" disabled={busy} onClick={onCancel}>Cancel</button>}<button type="submit" className="staff-primary-button" disabled={busy || cannotReview}>{draft ? "Use this menu" : initial ? "Save changes" : "Save menu"} <span aria-hidden="true">→</span></button></div>}
      </form>
    </section>
    <Modal show={confirm} onHide={() => !busy && setConfirm(false)} centered scrollable backdrop="static" keyboard={!busy} dialogClassName="staff-confirm-modal eh-dialog" backdropClassName="eh-cancel-backdrop" aria-labelledby="menu-confirm-title">
      <Modal.Header closeButton={!busy}><div><Modal.Title as="h2" id="menu-confirm-title">{initial ? "Confirm menu changes" : "Confirm new menu"}</Modal.Title></div></Modal.Header>
      <Modal.Body><p className="staff-confirm-intro">{slotScoped ? "Save this independent menu for the selected service." : "Save this menu to the reusable menu library."}</p><dl className="staff-confirm-details"><div><dt>Menu name</dt><dd>{name}</dd></div><div><dt>Meal</dt><dd>{mealLabel(meal)}</dd></div></dl><MenuContent content={html}/>{error && <Alert variant="danger" className="mt-3">{error}</Alert>}</Modal.Body>
      <Modal.Footer><button type="button" className="staff-outline-button" disabled={busy} onClick={() => {setConfirm(false);setError('');}}>Cancel</button><button type="button" className="staff-primary-button" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Confirm'}</button></Modal.Footer>
    </Modal>
  </div>;
}
