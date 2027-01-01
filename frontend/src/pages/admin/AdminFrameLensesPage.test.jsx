import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AdminFrameLensesPage from './AdminFrameLensesPage';
import { LensSelectionDrawer } from '@/components/product/LensSelectionDrawer';
import { DEFAULT_FRAME_LENSES } from '@/lib/frameLenses';
const mocks = vi.hoisted(() => ({ error: vi.fn(), save: vi.fn(), data: null }));
vi.mock('@/features/admin/adminApi', () => ({
  useGetSettingsQuery: () => ({ data: mocks.data }),
  useUpdateSettingsMutation: () => [mocks.save, { isLoading: false }],
}));
vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: mocks.error }),
}));
describe('frame lens admin', () => {
  it('saves eye power and the edited label renders in the customer drawer', async () => {
    mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
    mocks.save.mockImplementation(() => ({ unwrap: () => Promise.resolve({}) }));
    const view = render(<AdminFrameLensesPage eyePower />);
    fireEvent.change(screen.getAllByLabelText(/Customer label/)[0], {
      target: { value: 'Personalized power' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save eye power' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    const saved = mocks.save.mock.calls[0][0].frameLensConfiguration;
    expect(saved.packageCategories).toHaveLength(5);
    expect(saved.powerTypes[0].draftKey).toBeUndefined();
    expect(saved.prescriptionFields[0].fieldType).toBe('dropdown');
    view.unmount();
    render(
      <LensSelectionDrawer open configuration={saved} onClose={vi.fn()} onComplete={vi.fn()} />
    );
    expect(screen.getByRole('button', { name: /Personalized power/ })).toBeInTheDocument();
  });
});

it('requires SPH for new types and restores saved fields and types on remount', async () => {
  mocks.save.mockClear();
  mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
  mocks.save.mockImplementation((body) => ({
    unwrap: async () => {
      mocks.data = body;
      return body;
    },
  }));
  const view = render(<AdminFrameLensesPage eyePower />);
  const change = (input, value) => fireEvent.change(input, { target: { value } });
  for (const id of ['custom-one', 'custom-two']) {
    fireEvent.click(screen.getByText('Add power type'));
    const row = within(screen.getByText('New item').closest('details'));
    change(row.getByLabelText(/^ID/), id);
    change(row.getByLabelText(/Customer label/), id);
  }
  fireEvent.click(screen.getByText('Save eye power'));
  expect(mocks.save).not.toHaveBeenCalled();
  const sph = within(screen.getByText('SPH', { selector: 'summary' }).closest('details'));
  expect(sph.getByLabelText('Active')).toBeDisabled();
  for (const id of ['custom-one', 'custom-two']) fireEvent.click(sph.getByLabelText(id));
  fireEvent.click(screen.getByText('Add field'));
  const field = within(screen.getByText('New item').closest('details'));
  change(field.getByLabelText(/Key/), 'extra');
  change(field.getByLabelText(/Customer label/), 'Extra');
  change(field.getByLabelText(/Minimum/), -2);
  change(field.getByLabelText(/Maximum/), 2);
  change(field.getByLabelText(/Increment/), 0.25);
  change(field.getByLabelText(/Display order/), -1);
  fireEvent.click(field.getByLabelText('custom-one'));
  fireEvent.click(screen.getByText('Save eye power'));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  const saved = mocks.data.frameLensConfiguration;
  expect(saved.prescriptionFields[0]).toMatchObject({ key: 'extra', powerTypes: ['custom-one'] });
  expect(saved.prescriptionFields.filter((f) => f.required).map((f) => f.key)).toEqual(['sph']);
  view.unmount();
  render(<AdminFrameLensesPage eyePower />);
  expect(screen.getAllByDisplayValue('custom-two')[0]).toBeDefined();
  expect(screen.getByDisplayValue('Extra')).toBeInTheDocument();
}, 15000);

it('round trips multiple ranges and confirms removal', async () => {
  const config = structuredClone(DEFAULT_FRAME_LENSES);
  config.powerTypes = config.powerTypes.slice(0, 1);
  config.prescriptionFields = config.prescriptionFields.slice(0, 1);
  config.prescriptionFields[0].powerTypes = [config.powerTypes[0].id];
  mocks.data = { frameLensConfiguration: config };
  mocks.save.mockImplementation((body) => ({
    unwrap: async () => {
      mocks.data = body;
      return body;
    },
  }));
  const view = render(<AdminFrameLensesPage eyePower />);
  const table = () => within(screen.getByRole('table'));
  const set = (i, key, value) =>
    fireEvent.change(table().getByLabelText('Range ' + i + ' ' + key), { target: { value } });
  for (const [i, min, max, price] of [
    [1, -20, -0.25, 300],
    [2, 0, 20, 0],
  ]) {
    fireEvent.click(screen.getByText('Add Power Range'));
    set(i, 'min', min);
    set(i, 'max', max);
    set(i, 'price', price);
  }
  fireEvent.click(screen.getByText('Save eye power'));
  await waitFor(() =>
    expect(mocks.data.frameLensConfiguration.prescriptionFields[0].ranges).toHaveLength(2)
  );
  view.unmount();
  render(<AdminFrameLensesPage eyePower />);
  expect(table().getByLabelText('Range 1 price')).toHaveValue(300);
  const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
  fireEvent.click(table().getByLabelText('Delete range 2'));
  fireEvent.click(table().getByLabelText('Delete range 2'));
  confirm.mockRestore();
  set(1, 'max', 20);
  set(1, 'price', 100);
  fireEvent.click(screen.getByText('Save eye power'));
  await waitFor(() =>
    expect(mocks.data.frameLensConfiguration.prescriptionFields[0].ranges).toEqual([
      { min: -20, max: 20, price: 100, powerType: 'single-vision', packageId: config.packages[0].id, isActive: true },
    ])
  );
});
it('filters packages by type and keeps shared prices intact when editing one package', async () => {
  const config = structuredClone(DEFAULT_FRAME_LENSES);
  const [first, second, restricted, inactive] = config.packages;
  second.powerTypes = [];
  restricted.powerTypes = ['progressive'];
  inactive.isActive = false;
  const shared = { powerType: 'single-vision', min: -20, max: 20, price: 10, isActive: true };
  config.prescriptionFields[0].ranges = [shared];
  mocks.data = { frameLensConfiguration: config };
  mocks.save.mockImplementation(() => ({ unwrap: async () => ({}) }));
  render(<AdminFrameLensesPage eyePower />);
  const lens = screen.getByLabelText('Lens Package');
  const choices = () => Array.from(lens.options, (option) => option.value);
  expect(choices()).not.toContain(restricted.id);
  expect(choices()).not.toContain(inactive.id);
  fireEvent.change(screen.getByLabelText('Range 1 price'), { target: { value: '30' } });
  fireEvent.change(lens, { target: { value: second.id } });
  expect(screen.getByLabelText('Range 1 price')).toHaveValue(10);
  const type = screen.getByLabelText('Power type');
  fireEvent.change(type, { target: { value: type.options[1].value } });
  expect(choices()).toContain(restricted.id);
  fireEvent.click(screen.getByText('Save eye power'));
  await waitFor(() =>
    expect(mocks.save.mock.lastCall[0].frameLensConfiguration.prescriptionFields[0].ranges).toEqual([
      shared,
      { ...shared, packageId: first.id, price: 30 },
    ])
  );
});
it('keeps frame settings separate and preserves saved pricing', async () => {
  const config = structuredClone(DEFAULT_FRAME_LENSES);
  config.prescriptionFields[0].ranges = [
    { powerType: 'single-vision', min: -20, max: 20, price: 0, isActive: true },
  ];
  mocks.data = { frameLensConfiguration: config };
  mocks.save.mockClear();
  mocks.save.mockImplementation(() => ({ unwrap: async () => ({}) }));
  render(<AdminFrameLensesPage />);
  expect(screen.queryByText('Add power type')).toBeNull();
  expect(screen.getByText(/Manage Lens Packages/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText(/Drawer title/), { target: { value: 'New drawer' } });
  fireEvent.click(screen.getByText('Save lens configuration'));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.save.mock.calls[0][0].frameLensConfiguration.prescriptionFields[0].ranges).toEqual(
    config.prescriptionFields[0].ranges
  );
});
it('fills both SPH gaps without guessing prices and explains an outdated server', async () => {
  const config = structuredClone(DEFAULT_FRAME_LENSES);
  const band = {
    powerType: 'single-vision', packageId: config.packages[0].id,
    min: -0.25, max: 1, price: 3000, isActive: true,
  };
  Object.assign(config.prescriptionFields[0], { max: 8, ranges: [band] });
  mocks.data = { frameLensConfiguration: config };
  mocks.save.mockImplementation(() => ({
    unwrap: async () => {
      throw { data: { errors: [{ message: "Unrecognized key(s) in object: 'packageId'" }] } };
    },
  }));
  render(<AdminFrameLensesPage eyePower />);
  expect(screen.queryByText(/Optional gaps for this package/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByText('Add missing ranges'));
  for (const i of [1, 3]) {
    const price = screen.getByLabelText('Range ' + i + ' price');
    expect(price).toHaveValue(null);
    fireEvent.change(price, { target: { value: '0' } });
  }
  fireEvent.click(screen.getByText('Save eye power'));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining('Update the backend')));
  expect(mocks.save.mock.lastCall[0].frameLensConfiguration.prescriptionFields[0].ranges).toEqual([
    { ...band, min: -20, max: -0.5, price: 0 },
    band,
    { ...band, min: 1.25, max: 8, price: 0 },
  ]);
  expect(screen.getByLabelText('Range 2 price')).toHaveValue(3000);
});
it('surfaces server errors and keeps the draft', async () => {
  mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
  mocks.save.mockImplementation(() => ({
    unwrap: async () => {
      throw { data: { errors: [{ message: 'Overlapping ranges' }] } };
    },
  }));
  render(<AdminFrameLensesPage eyePower />);
  fireEvent.click(screen.getByText('Save eye power'));
  await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('Overlapping ranges'));
});
