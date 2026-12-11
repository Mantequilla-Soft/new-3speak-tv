/**
 * A Hive body shown as plain text: every character escaped, line breaks kept.
 *
 * What a page shows when the markdown renderer is not loaded yet or refuses a
 * body. Never fall back to the raw body itself: it is author-controlled HTML,
 * and it would reach the page without passing the sanitizer.
 *
 * Kept out of renderer.js so the fallback costs nothing to import.
 */
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function plainTextToHtml(text) {
  const escaped = String(text ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
  return escaped ? `<p>${escaped.replace(/\r?\n/g, '<br>')}</p>` : '';
}
