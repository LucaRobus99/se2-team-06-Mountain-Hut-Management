// Contact-field rules shared by login, registration, password recovery,
// My Account and staff reservations (MH-07). Keep them identical to
// backend/src/utils/validation.js so the UI never accepts what the API refuses.

// Same rule as /^[^\s@]+@[^\s@]+\.[^\s@]+$/, checked in linear time (Sonar S8786):
// no whitespace, exactly one "@" with text before it, and a "." inside the domain.
export function isValidEmail(value) {
  if (typeof value !== 'string' || /\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@')) return false;
  return value.slice(at + 2, -1).includes('.');
}

// International mobile numbers: +, digits, spaces, dashes, dots, parentheses,
// with at least 6 digits.
export function isValidPhone(value) {
  return typeof value === 'string' && /^[+\d\s().-]+$/.test(value) && value.replace(/\D/g, '').length >= 6;
}
