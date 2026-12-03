/**
 * Removes every trailing "/" from a string ("https://x.io//" -> "https://x.io").
 * A plain loop instead of /\/+$/: that regex backtracks on long runs of
 * slashes (Sonar S8786), and this helper keeps the rule in one place.
 */
export function trimTrailingSlashes(value) {
  const text = String(value);
  let end = text.length;
  while (end > 0 && text[end - 1] === '/') end -= 1;
  return text.slice(0, end);
}
