import { useState } from 'react';
import '../styles/password-visibility.css';

export function PasswordEye({ visible = false }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>{visible && <path d="m3 3 18 18"/>}</svg>;
}

export default function PasswordInput({ id, value, disabled, ...props }) {
  const [visible, setVisible] = useState(false);
  const shown = visible;
  return <div className="eh-password-input eh-password-visibility">
    <input {...props} id={id} value={value} disabled={disabled} type={shown ? 'text' : 'password'}/>
    <button type="button" aria-controls={id} aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown} disabled={disabled} onClick={() => setVisible(!visible)}><PasswordEye visible={shown}/></button>
  </div>;
}
