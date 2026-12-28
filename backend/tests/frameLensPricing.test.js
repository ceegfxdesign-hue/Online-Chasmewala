import { it, expect } from '@jest/globals';
import { DEFAULT_FRAME_LENS_CONFIGURATION } from '../src/constants/frameLenses.js';
import { frameLensSchema } from '../src/validators/frameLenses.validator.js';
import { pricePrescription } from '../src/services/frameLensPricing.js';

const band = (min, max, price = 2) => ({ min, max, price, powerType: 'progressive' });
it('isolates package coverage and only inherits unscoped legacy prices', () => {
  const c = structuredClone(DEFAULT_FRAME_LENS_CONFIGURATION);
  const mode = c.powerTypes.find((t) => t.id === 'progressive');
  const [a, b] = c.packages;
  const [sph] = c.prescriptionFields;
  const rx = { method: 'manual', values: { 'rightEye:sph': '-1', 'leftEye:sph': '1' } };
  const quote = (pack) => pricePrescription(c, mode, rx, pack.id).powerPrice;
  sph.ranges = [{ ...band(-20, 20, 15), packageId: a.id }];
  expect(quote(a)).toBe(30);
  expect(() => quote(b)).toThrow(/No configured price/);
  sph.ranges.push(band(-20, 20, 10));
  expect(quote(b)).toBe(20);
  expect(quote(a)).toBe(30);
  const valid = () => frameLensSchema.safeParse(c).success;
  sph.ranges.push({ ...band(-20, 0), packageId: b.id });
  expect(valid()).toBe(false);
  expect(() => quote(b)).toThrow(/No configured price/);
  sph.ranges.push({ ...band(0.25, 20), packageId: b.id });
  expect(valid()).toBe(true);
  expect(quote(b)).toBe(4);
  b.powerTypes = ['single-vision'];
  expect(valid()).toBe(false);
  b.powerTypes = [];
  expect(valid()).toBe(true);
  sph.ranges[0].packageId = 'missing';
  expect(valid()).toBe(false);
});
it('supports exact decimal boundaries, identical eyes, and independent fields', () => {
  const c = structuredClone(DEFAULT_FRAME_LENS_CONFIGURATION);
  const mode = c.powerTypes.find((t) => t.id === 'progressive');
  const [sph, cyl, , add] = c.prescriptionFields;
  Object.assign(sph, {
    min: -0.3,
    max: 0.3,
    step: 0.1,
    ranges: [band(-0.3, -0.1, 0), band(0, 0.3, 12.25)],
  });
  cyl.ranges = [band(-10, 0, 1.1)];
  add.ranges = [band(0.75, 3.5, 5)];
  expect(frameLensSchema.safeParse(c).success).toBe(true);
  const values = {
    'rightEye:sph': '+0.30',
    'leftEye:sph': '0.3',
    'leftEye:cyl': '-1',
    'leftEye:add': '1',
  };
  const quote = () => pricePrescription(c, mode, { method: 'manual', values });
  expect(quote).toThrow(/Axis/);
  values['leftEye:axis'] = '90';
  expect(quote().powerPrice).toBe(30.6);
  values['leftEye:sph'] = '-0.10';
  expect(quote().powerPrice).toBe(18.35);
  for (const value of ['0.15', '0.30001', '1', 'NaN', ' ']) {
    values['leftEye:sph'] = value;
    expect(quote).toThrow();
  }
  expect(pricePrescription(c, mode, { method: 'later' }).powerPrice).toBe(0);
});
it('rejects inconsistent field assignments and incomplete or invalid bands', () => {
  const c = structuredClone(DEFAULT_FRAME_LENS_CONFIGURATION);
  const [sph, , axis] = c.prescriptionFields;
  const valid = () => frameLensSchema.safeParse(c).success;
  for (const ranges of [
    [band(-20, 0), band(0, 20)],
    [band(-20, 20), band(-20, 20)],
    [band(2, 1)],
    [{...band(-20,20),isActive:false}],
    [band(-20,20,0.001)],
    [band(-20, -0.5), band(0, 20)],
    [band(-20, 20, -1)],
    [band(-20, 0.01)],
    [{ ...band(-20, 20), powerType: 'missing' }],
  ]) {
    sph.ranges = ranges;
    expect(valid()).toBe(false);
  }
  sph.ranges = [];
  axis.isActive = false;
  expect(valid()).toBe(false);
  axis.isActive = true;
  sph.isActive = false;
  expect(valid()).toBe(false);
});
