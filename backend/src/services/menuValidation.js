import { ValidationError } from '../errors/AppError.js';

export const MAX_MENU_NAME_LENGTH = 100;
export const MAX_MENU_CONTENT_LENGTH = 20_000;

/**
 * Rich-text subset allowed in a menu (MH-10: bold, italic, item lists with
 * sub-items, paragraphs, line breaks). Everything else is removed.
 */
const ALLOWED_TAGS = new Set(['p', 'br', 'b', 'strong', 'i', 'em', 'ul', 'ol', 'li']);

/** Elements removed together with everything inside them. */
const DROP_WITH_CONTENT = ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'template', 'noscript', 'textarea', 'title'];

/**
 * Validates a menu name and content (shared by library menus and slot menus).
 * `partial: true` accepts a missing name/content (for updates); a field that is
 * present must still be valid. Returns the trimmed name and sanitized content.
 */
export function validateMenuInput({ name, content } = {}, { partial = false } = {}) {
  const errors = [];

  if (name === undefined && partial) {
    // keep the current name
  } else if (typeof name !== 'string' || name.trim() === '') {
    errors.push({ field: 'name', rule: 'required', message: 'Menu name is required.' });
  } else if (name.trim().length > MAX_MENU_NAME_LENGTH) {
    errors.push({ field: 'name', rule: 'too_long', message: `Menu name cannot exceed ${MAX_MENU_NAME_LENGTH} characters.` });
  }

  let sanitized;
  if (content === undefined && partial) {
    // keep the current content
  } else if (typeof content !== 'string' || content.trim() === '') {
    errors.push({ field: 'content', rule: 'required', message: 'Menu content is required.' });
  } else if (content.length > MAX_MENU_CONTENT_LENGTH) {
    errors.push({ field: 'content', rule: 'too_long', message: `Menu content cannot exceed ${MAX_MENU_CONTENT_LENGTH} characters.` });
  } else {
    sanitized = sanitizeRichText(content.trim());
    if (stripTags(sanitized).trim() === '') {
      errors.push({ field: 'content', rule: 'required', message: 'Menu content is required.' });
    }
  }

  if (errors.length > 0) {
    throw new ValidationError('Invalid menu input.', 'VALIDATION_ERROR', errors);
  }

  return {
    name: typeof name === 'string' ? name.trim() : undefined,
    content: sanitized,
  };
}

/**
 * Allow-list sanitizer: keeps only ALLOWED_TAGS, always without attributes
 * (so no event handlers, links or styles can survive), drops dangerous
 * elements with their content, removes comments, and escapes any remaining
 * `<` / `>` that is not part of an allowed tag.
 */
export function sanitizeRichText(html) {
  let out = String(html);
  out = out.replace(/<!--[\s\S]*?(-->|$)/g, '');
  for (const tag of DROP_WITH_CONTENT) {
    out = out.replace(new RegExp(`<${tag}\\b[\\s\\S]*?(<\\/${tag}\\s*>|$)`, 'gi'), '');
  }
  // Any tag-like token: keep allowed tags bare, drop everything else.
  out = out.replace(/<\/?([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*>/g, (match, tagName) => {
    const tag = tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) return '';
    if (tag === 'br') return '<br>';
    return match.startsWith('</') ? `</${tag}>` : `<${tag}>`;
  });
  // Escape leftover angle brackets in the text between allowed tags, so no
  // partial or malformed tag reaches a client.
  return out
    .split(/(<\/?(?:p|b|strong|i|em|ul|ol|li)>|<br>)/g)
    .map((part, index) => (index % 2 === 1 ? part : part.replace(/</g, '&lt;').replace(/>/g, '&gt;')))
    .join('');
}

// Linear scan instead of /<[^>]*>/g, which is quadratic on many unclosed "<"
// (Sonar S8786). Same result: an unclosed "<" and what follows stay as text.
function stripTags(html) {
  let text = '';
  let from = 0;
  while (from < html.length) {
    const open = html.indexOf('<', from);
    const close = open === -1 ? -1 : html.indexOf('>', open);
    if (close === -1) { text += html.slice(from); break; }
    text += html.slice(from, open);
    from = close + 1;
  }
  return text.replaceAll('&nbsp;', ' ');
}
