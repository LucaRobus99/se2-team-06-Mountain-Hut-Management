import PasswordInput from '../components/PasswordInput.jsx';
import { useState } from 'react';
import { Alert } from 'react-bootstrap';
import { useAuth } from '../auth/AuthContext.jsx';
import { changeMyPassword } from '../api/auth.js';
import AccountIcon from '../components/AccountIcon.jsx';
import '../styles/staff-account.css';

export default function StaffAccountPage() {
  const { user, refreshUser } = useAuth();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState(null);
  const [success, setSuccess] = useState(false);
  const initials = user?.displayName?.trim().split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase() || 'ST';
  const role = user?.role === 'warden' ? 'Warden' : 'Employee';
  function clearFields() { setCurrent(''); setPassword(''); setConfirm(''); setFieldError(null); }
  const validationProps = field => ({ 'aria-invalid': fieldError?.field === field, 'aria-describedby': fieldError?.field === field ? `staff-${field}-error` : undefined });
  const feedback = field => fieldError?.field === field && <p className="staff-field-error" id={`staff-${field}-error`} role="alert">{fieldError.message}</p>;
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setError(''); setSuccess(false); setFieldError(null);
    if (!current) return setFieldError({ field: 'current-password', message: 'Enter your current password.' });
    if (password.length < 8 || password.length > 128) return setFieldError({ field: 'new-password', message: 'Use between 8 and 128 characters.' });
    if (password === current) return setFieldError({ field: 'new-password', message: 'Choose a different new password.' });
    if (password !== confirm) return setFieldError({ field: 'confirm-password', message: 'The new passwords do not match.' });
    setBusy(true);
    try {
      await changeMyPassword({ currentPassword: current, newPassword: password });
      clearFields(); setSuccess(true);
      // A refresh failure must not imply the completed password change failed.
      try { await refreshUser(); } catch { /* session refresh is best effort */ }
    } catch (err) { setError(err.message || 'Unable to change your password.'); }
    finally { setBusy(false); }
  }
  return <section className="staff-page staff-account-page">
    <header className="staff-page-heading"><div><h1>My account</h1></div></header>
    <div className="staff-account-grid">
      <section className="staff-panel staff-account-identity" aria-label="Account information">
        <div className="staff-account-identity-top"><span className="staff-account-portrait" aria-hidden="true">{initials}</span><div><h2>{user?.displayName || 'Staff member'}</h2><span className="staff-account-role">{role}</span></div></div>
        <dl><div><dt><AccountIcon name="mail"/> Email</dt><dd>{user?.email || '—'}</dd></div></dl>
        <p className="staff-account-help">Your staff identity and permissions are managed by the hut.</p>
      </section>
      <section className="staff-panel staff-account-security">
        <div className="staff-account-security-heading"><span className="staff-account-icon"><AccountIcon name="shield" size={25}/></span><div><h2>Password &amp; security</h2></div></div>
        {error && <Alert variant="danger" role="alert">{error}</Alert>}
        {success && <Alert variant="success" role="status">Your password was changed successfully.</Alert>}
        <form className="staff-account-form" onSubmit={submit} noValidate>
          <label htmlFor="staff-current-password">Current password</label><PasswordInput {...validationProps("current-password")} id="staff-current-password" autoComplete="current-password" required value={current} disabled={busy} onChange={e=>{setCurrent(e.target.value);setSuccess(false);setFieldError(null);setError('');}}/>{feedback("current-password")}
          <label htmlFor="staff-new-password">New password</label><PasswordInput {...validationProps("new-password")} id="staff-new-password" autoComplete="new-password" required minLength={8} maxLength={128} value={password} disabled={busy} onChange={e=>{setPassword(e.target.value);setSuccess(false);setFieldError(null);setError('');}}/>{feedback("new-password")}
          {fieldError?.field !== "new-password" && <small>Use 8–128 characters.</small>}
          <label htmlFor="staff-confirm-password">Confirm new password</label><PasswordInput {...validationProps("confirm-password")} id="staff-confirm-password" autoComplete="new-password" required value={confirm} disabled={busy} onChange={e=>{setConfirm(e.target.value);setSuccess(false);setFieldError(null);setError('');}}/>{feedback("confirm-password")}
          <div className="staff-account-actions"><button type="button" className="staff-outline-button" disabled={busy} onClick={()=>{clearFields();setError('');setSuccess(false);}}>Clear</button><button type="submit" className="staff-primary-button" disabled={busy}>{busy ? 'Updating…' : 'Change password'}</button></div>
        </form>
      </section>
    </div>
  </section>;
}
