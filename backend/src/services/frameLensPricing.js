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
    const groups = new Map();
    for (const r of f.ranges || []) {
      const label = [f.key, r.powerType, r.packageId].filter(Boolean).join(' / ');
      if (r.packageId && !config.packages.some(
        (pack) => pack.id === r.packageId && applies(pack, r.powerType)
      ))
        issue(label + ' needs a compatible lens package');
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
      if (!groups.has(label)) groups.set(label, []);
      if (r.isActive !== false) groups.get(label).push({ lo, hi });
    }
    for (const [label, bands] of groups) {
      let previousMax = -Infinity;
      for (const { lo, hi } of bands.sort((a, b) => a.lo - b.lo)) {
        if (lo <= previousMax) issue(label + ' has overlapping active ranges');
        previousMax = Math.max(previousMax, hi);
      }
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

function findPowerRange(field, ranges, value) {
  const n = ticks(value);
  if (!supported(field, n)) throw ApiError.unprocessable('Unsupported ' + field.key + ' value');
  const range = ranges.find(
    (r) => r.isActive !== false && ticks(r.min) <= n && n <= ticks(r.max)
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

export function pricePrescription(config, mode, rx, packageId) {
  if (!mode.requiresPrescription || ['upload', 'later'].includes(rx?.method))
    return { charges: [], powerPrice: 0 };
  if (rx?.method !== 'manual') throw ApiError.unprocessable('Prescription required');
  const byField = new Map();
  const entries = validatePrescription(config, mode, rx);
  for (const { field, value } of entries) {
    const bands = (field.ranges || []).filter((r) => r.powerType === mode.id);
    const specific = bands.filter((r) => r.packageId === packageId);
    // Legacy shared bands apply only when the entire package override is absent.
    const ranges = specific.length ? specific : bands.filter((r) => !r.packageId);
    if (!powerKeys.includes(field.key) && !ranges.length) continue;
    const { price } = findPowerRange(field, ranges, value);
    // Validate both eyes, then bill the higher price once for each prescription field.
    const current = byField.get(field.key);
    if (!current || price > current.price) byField.set(field.key, { key: field.key, price });
  }
  const charges = [...byField.values()];
  const total = charges.reduce((sum, charge) => sum + ticks(charge.price, 2), 0);
  if (!Number.isSafeInteger(total)) throw ApiError.unprocessable('Invalid power total');
  return {
    charges,
    powerPrice: total / 100,
    values: Object.fromEntries(entries.map((e) => [e.key, e.value])),
  };
}
