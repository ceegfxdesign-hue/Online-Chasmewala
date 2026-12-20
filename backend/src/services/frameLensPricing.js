import { ApiError } from '../utils/ApiError.js';

const applies = (field, id) => !field.powerTypes.length || field.powerTypes.includes(id);
const eyes = ['rightEye', 'leftEye'];
const powerKeys = ['sph', 'cyl', 'add'];
// Use the storefront's four decimal power precision. All arithmetic is in integer ticks.
function ticks(value, places = 4) {
  const text = String(value).trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return NaN;
  const [whole, fraction = ''] = text.replace(/^[+-]/, '').split('.');
  if (/[1-9]/.test(fraction.slice(places))) return NaN;
  const n = Number(whole + fraction.slice(0, places).padEnd(places, '0'));
  return Number.isSafeInteger(n) ? (text.startsWith('-') ? -n : n) : NaN;
}
function supported(f, n) {
  return n >= ticks(f.min) && n <= ticks(f.max) && (n - ticks(f.min)) % ticks(f.step) === 0;
}

export function validateFields(config, issue) {
  const modes = config.powerTypes;
  for (const f of config.prescriptionFields) {
    const min = ticks(f.min),
      max = ticks(f.max),
      step = ticks(f.step);
    if (!(step > 0 && max >= min && max - min <= 5000 * step && (max - min) % step === 0)) {
      issue(
        f.key +
          ' needs valid bounds aligned to the increment (up to four decimal places and 5000 steps)'
      );
      continue;
    }
    if (['sph', 'axis', 'cyl'].includes(f.key) && (f.scope !== 'per-eye' || f.fieldType === 'text'))
      issue(f.key + ' must be numeric and per eye');
    if (f.fieldType === 'text' && (f.ranges?.length || powerKeys.includes(f.key)))
      issue(f.key + ' must be numeric');
    const seen = new Set();
    const byType = new Map();
    for (const r of f.ranges || []) {
      const label = f.key + ' / ' + r.powerType;
      if (
        !modes.some((m) => m.id === r.powerType && m.requiresPrescription) ||
        !applies(f, r.powerType)
      )
        issue(label + ' has an invalid power type assignment');
      const lo = ticks(r.min),
        hi = ticks(r.max);
      if (lo > hi) issue(label + ' minimum exceeds maximum');
      if (!supported(f, lo) || !supported(f, hi))
        issue(label + ' range must match field bounds and increment');
      if (!(ticks(r.price, 2) >= 0))
        issue(label + ' needs a nonnegative price with at most two decimals');
      const key = [r.powerType, lo, hi].join(':');
      if (seen.has(key)) issue(label + ' has a duplicate range');
      seen.add(key);
      if (!byType.has(r.powerType)) byType.set(r.powerType, []);
      if (r.isActive !== false) byType.get(r.powerType).push({ lo, hi });
    }
    for (const [id, bands] of byType) {
      let next = min;
      for (const { lo, hi } of bands.sort((a, b) => a.lo - b.lo)) {
        if (lo < next) issue(f.key + ' / ' + id + ' has overlapping active ranges');
        if (lo > next) issue(f.key + ' / ' + id + ' has a gap in coverage');
        next = hi + step;
      }
      if (next !== max + step) issue(f.key + ' / ' + id + ' requires complete active coverage');
    }
  }
  for (const mode of modes) {
    const fields = config.prescriptionFields.filter((f) => applies(f, mode.id));
    if (new Set(fields.map((f) => f.key)).size !== fields.length)
      issue(mode.label + ' has duplicate prescription fields');
    if (!mode.requiresPrescription) continue;
    const active = (key) => fields.some((f) => f.key === key && f.isActive);
    if (!active('sph')) issue(mode.label + ' requires active SPH');
    if (active('cyl') && !active('axis')) issue(mode.label + ' requires Axis with CYL');
  }
}

export function findPowerRange(field, id, value) {
  const n = ticks(value);
  if (!supported(field, n)) throw ApiError.unprocessable('Unsupported ' + field.key + ' value');
  const range = field.ranges?.find(
    (r) => r.powerType === id && r.isActive !== false && ticks(r.min) <= n && n <= ticks(r.max)
  );
  if (!range) throw ApiError.unprocessable('No configured price for ' + field.key);
  return range;
}

export function validatePrescription(config, mode, rx) {
  const fields = config.prescriptionFields.filter((f) => f.isActive && applies(f, mode.id));
  const values = new Map(rx.values instanceof Map ? rx.values : Object.entries(rx.values || {}));
  function add(key, value) {
    if (values.has(key) && values.get(key) !== value)
      throw ApiError.unprocessable('Conflicting ' + key);
    values.set(key, value);
  }
  for (const eye of eyes)
    for (const [key, value] of Object.entries(rx[eye] || {}))
      if (value !== '') add(eye + ':' + key, value);
  if (rx.pd) add('pd', rx.pd);
  const entries = [];
  for (const f of fields) {
    for (const eye of f.scope === 'shared' ? [''] : eyes) {
      const key = eye ? eye + ':' + f.key : f.key;
      const raw = values.get(key);
      values.delete(key);
      if (raw === undefined || raw === '') continue;
      if (f.fieldType !== 'text' && !supported(f, ticks(raw)))
        throw ApiError.unprocessable('Unsupported ' + key);
      entries.push({ key, field: f, value: raw });
    }
  }
  if (values.size) throw ApiError.unprocessable('Unexpected prescription field');
  for (const eye of eyes) {
    const entry = (k) => entries.find((e) => e.key === eye + ':' + k);
    if (!entry('sph')) throw ApiError.unprocessable('SPH required for ' + eye);
    if (entry('cyl') && ticks(entry('cyl').value) !== 0 && !entry('axis'))
      throw ApiError.unprocessable('Axis required for ' + eye);
  }
  return entries;
}

export function pricePrescription(config, mode, rx) {
  if (!mode.requiresPrescription || ['upload', 'later'].includes(rx?.method))
    return { charges: [], powerPrice: 0 };
  if (rx?.method !== 'manual') throw ApiError.unprocessable('Prescription required');
  const charges = [];
  let total = 0;
  const entries = validatePrescription(config, mode, rx);
  for (const { key, field, value } of entries) {
    if (!powerKeys.includes(field.key) && !field.ranges?.some((r) => r.powerType === mode.id))
      continue;
    const { price } = findPowerRange(field, mode.id, value);
    total += ticks(price, 2);
    if (!Number.isSafeInteger(total)) throw ApiError.unprocessable('Invalid power total');
    charges.push({ key, price });
  }
  return {
    charges,
    powerPrice: total / 100,
    values: Object.fromEntries(entries.map((e) => [e.key, e.value])),
  };
}
