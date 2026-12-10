import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import AdminLensPackagesPage from './AdminLensPackagesPage';
import { DEFAULT_FRAME_LENSES } from '@/lib/frameLenses';
import userEvent from '@testing-library/user-event';
const mocks = vi.hoisted(() => ({ save: vi.fn(), data: null, syncAll: vi.fn(), toastSuccess: vi.fn(), toastError: vi.fn() }));
vi.mock('@/features/admin/adminApi', () => ({
 useGetSettingsQuery: () => ({ data: mocks.data }),
 useUpdateSettingsMutation: () => [mocks.save, { isLoading: false }],
}));
vi.mock('@/features/products/lensPackageSync', () => ({
 enablePackageOnAllFrames: mocks.syncAll,
}));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ success: mocks.toastSuccess, error: mocks.toastError }) }));
describe('dedicated lens package editor', () => {
 it('keeps focus while typing complete package fields and saves the typed values', async () => {
  const user = userEvent.setup();
  mocks.save.mockClear();
  mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
  mocks.save.mockImplementation(payload => ({ unwrap: async () => { mocks.data = payload; } }));
  render(<AdminLensPackagesPage />);
  await user.click(screen.getByRole('button', { name: 'Add Lens Package' }));
  const modal = within(screen.getByRole('dialog'));
  for (const [label, value] of [[/Package ID/, 'focus-test'], [/Package name/, 'Premium Lens Package'], ['Warranty', '1 Year Warranty']]) {
   const input = modal.getByLabelText(label);
   await user.type(input, value);
   expect(input).toHaveValue(value);
   expect(input).toHaveFocus();
  }
  await user.click(modal.getByRole('button', { name: 'Save package' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.data.frameLensConfiguration.packages.at(-1)).toMatchObject({ id: 'focus-test', name: 'Premium Lens Package', warranty: '1 Year Warranty' });
  mocks.save.mockClear();
 });
 it('creates a full package, edits details and deletes without changing other settings', async () => {
  mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
  mocks.save.mockImplementation(payload => ({ unwrap: async () => { mocks.data = payload; } }));
  render(<AdminLensPackagesPage />);
  fireEvent.click(screen.getByRole('button',{name:'Add Lens Package'}));
  let modal = within(screen.getByRole('dialog'));
  fireEvent.change(modal.getByLabelText(/Package ID/),{target:{value:'custom-package'}});
  fireEvent.change(modal.getByLabelText(/Package name/),{target:{value:'Custom Package'}});
  fireEvent.change(modal.getByLabelText('Ribbon text'),{target:{value:'Free Lenses'}});
  fireEvent.change(modal.getByLabelText('Ribbon color'),{target:{value:'blue'}});
  fireEvent.change(modal.getByLabelText('Warranty'),{target:{value:'1 Year Warranty'}});
  fireEvent.change(modal.getByLabelText('Original MRP (lens extra)'),{target:{value:'500'}});
  fireEvent.change(modal.getByLabelText('Coupon tag text'),{target:{value:'Coupon : SINGLE'}});
  fireEvent.click(modal.getByRole('button',{name:'Add feature'}));
  fireEvent.change(modal.getByLabelText(/Feature 1/),{target:{value:'Scratch Resistant'}});
  fireEvent.change(modal.getByLabelText('Icon 1'),{target:{value:'🛡️'}});
  fireEvent.click(modal.getByRole('button',{name:'Save package'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledOnce());
  expect(mocks.data.frameLensConfiguration.packages.at(-1)).toMatchObject({id:'custom-package',ribbonColor:'blue',warranty:'1 Year Warranty',mrp:500,featureIcons:['🛡️']});
  expect(mocks.data.frameLensConfiguration.powerTypes).toEqual(DEFAULT_FRAME_LENSES.powerTypes);
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  fireEvent.click(screen.getByRole('button',{name:'Edit Custom Package'}));
  modal = within(screen.getByRole('dialog'));
  expect(modal.getByLabelText(/Package ID/)).toBeDisabled();
  fireEvent.change(modal.getByLabelText(/Package name/),{target:{value:'Updated Package'}});
  fireEvent.click(modal.getByRole('button',{name:'Save package'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledTimes(2));
  await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  const confirm = vi.spyOn(window,'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button',{name:'Delete Updated Package'}));
  await waitFor(()=>expect(mocks.save).toHaveBeenCalledTimes(3));
  expect(mocks.data.frameLensConfiguration.packages.some(p=>p.id==='custom-package')).toBe(false);
  confirm.mockRestore();
 });

 it('enables an existing package on all restricted frames from the table action', async () => {
  mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
  mocks.syncAll.mockResolvedValueOnce({ targetedCount: 12, updatedCount: 12, failedCount: 0 });
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
  render(<AdminLensPackagesPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Enable Anti-Glare Premium on all frames' }));
  await waitFor(() => expect(mocks.syncAll).toHaveBeenCalledWith('anti-glare'));
  await waitFor(() => expect(mocks.toastSuccess).toHaveBeenCalledWith('Enabled "Anti-Glare Premium" on 12 frames.'));
  confirm.mockRestore();
 });
});
