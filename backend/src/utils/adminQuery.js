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

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function buildDateRangeFilter(from, to) {
  if (!from && !to) return null;
  const range = {};

  if (from) {
    const start = new Date(from);
    if (!Number.isNaN(start.getTime())) {
      if (DATE_ONLY_PATTERN.test(String(from).trim())) {
        start.setUTCHours(0, 0, 0, 0);
      }
      range.$gte = start;
    }
  }

  if (to) {
    const end = new Date(to);
    if (!Number.isNaN(end.getTime())) {
      if (DATE_ONLY_PATTERN.test(String(to).trim())) {
        end.setUTCHours(23, 59, 59, 999);
      }
      range.$lte = end;
    }
  }

  return Object.keys(range).length ? range : null;
}
