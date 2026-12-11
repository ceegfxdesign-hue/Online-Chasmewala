/**
 * Shared sanitization and query-building helpers for admin list endpoints.
 */

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function buildSearchRegex(term) {
  if (typeof term !== 'string') return null;
  const trimmed = term.trim();
  if (!trimmed) return null;
  return new RegExp(escapeRegex(trimmed), 'i');
}
