import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdminLensPackagesPage from './AdminLensPackagesPage';
import { DEFAULT_FRAME_LENSES } from '@/lib/frameLenses';
import userEvent from '@testing-library/user-event';

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  data: null,
  updateProductTypes: vi.fn(),
  toastSuccess: vi.fn(),
  toastError: vi.fn(),
}));

vi.mock('@/features/admin/adminApi', () => ({
  useGetSettingsQuery: () => ({ data: mocks.data }),
  useUpdateSettingsMutation: () => [mocks.save, { isLoading: false }],
}));

vi.mock('@/features/products/lensPackageSync', () => ({
  updatePackageProductTypes: mocks.updateProductTypes,
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ success: mocks.toastSuccess, error: mocks.toastError }),
}));

describe('dedicated lens package editor', () => {
  beforeEach(() => {
    mocks.save.mockReset();
    mocks.updateProductTypes.mockReset();
    mocks.toastSuccess.mockReset();
    mocks.toastError.mockReset();
  });

  it('keeps focus while typing complete package fields and saves the typed values', async () => {
    const user = userEvent.setup();
    mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
    mocks.save.mockImplementation((payload) => ({
      unwrap: async () => {
        mocks.data = payload;
      },
    }));
    render(<AdminLensPackagesPage />);
    await user.click(screen.getByRole('button', { name: 'Add Lens Package' }));
    const modal = within(screen.getByRole('dialog'));
    for (const [label, value] of [
      [/Package ID/, 'focus-test'],
      [/Package name/, 'Premium Lens Package'],
      ['Warranty', '1 Year Warranty'],
    ]) {
      const input = modal.getByLabelText(label);
      await user.type(input, value);
      expect(input).toHaveValue(value);
      expect(input).toHaveFocus();
    }
    await user.click(modal.getByRole('button', { name: 'Save package' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    expect(mocks.data.frameLensConfiguration.packages.at(-1)).toMatchObject({
      id: 'focus-test',
      name: 'Premium Lens Package',
      warranty: '1 Year Warranty',
      enabledProductTypes: [],
    });
  });

  it('creates a full package, edits details and deletes without changing other settings', async () => {
    mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
    mocks.save.mockImplementation((payload) => ({
      unwrap: async () => {
        mocks.data = payload;
      },
    }));
    render(<AdminLensPackagesPage />);
    fireEvent.click(screen.getByRole('button', { name: 'Add Lens Package' }));
    let modal = within(screen.getByRole('dialog'));
    fireEvent.change(modal.getByLabelText(/Package ID/), { target: { value: 'custom-package' } });
    fireEvent.change(modal.getByLabelText(/Package name/), { target: { value: 'Custom Package' } });
    fireEvent.change(modal.getByLabelText('Ribbon text'), { target: { value: 'Free Lenses' } });
    fireEvent.change(modal.getByLabelText('Ribbon color'), { target: { value: 'blue' } });
    fireEvent.change(modal.getByLabelText('Warranty'), { target: { value: '1 Year Warranty' } });
    fireEvent.change(modal.getByLabelText('Original MRP (lens extra)'), { target: { value: '500' } });
    fireEvent.change(modal.getByLabelText('Coupon tag text'), { target: { value: 'Coupon : SINGLE' } });
    fireEvent.click(modal.getByRole('button', { name: 'Add feature' }));
    fireEvent.change(modal.getByLabelText(/Feature 1/), { target: { value: 'Scratch Resistant' } });
    fireEvent.change(modal.getByLabelText('Icon 1'), { target: { value: '🛡️' } });
    fireEvent.click(modal.getByRole('button', { name: 'Save package' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledOnce());
    expect(mocks.data.frameLensConfiguration.packages.at(-1)).toMatchObject({
      id: 'custom-package',
      ribbonColor: 'blue',
      warranty: '1 Year Warranty',
      mrp: 500,
      featureIcons: ['🛡️'],
    });
    expect(mocks.data.frameLensConfiguration.powerTypes).toEqual(DEFAULT_FRAME_LENSES.powerTypes);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'Edit Custom Package' }));
    modal = within(screen.getByRole('dialog'));
    expect(modal.getByLabelText(/Package ID/)).toBeDisabled();
    fireEvent.change(modal.getByLabelText(/Package name/), { target: { value: 'Updated Package' } });
    fireEvent.click(modal.getByRole('button', { name: 'Save package' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    fireEvent.click(screen.getByRole('button', { name: 'Delete Updated Package' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledTimes(3));
    expect(mocks.data.frameLensConfiguration.packages.some((p) => p.id === 'custom-package')).toBe(
      false
    );
    confirm.mockRestore();
  });

  it('replaces "Enable on all frames" with an "Enable for" dropdown supporting multi-select, apply, persistence, and deselection', async () => {
    const user = userEvent.setup();
    mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
    mocks.updateProductTypes.mockImplementation(async (packageId, productTypes) => {
      const target = mocks.data.frameLensConfiguration.packages.find((p) => p.id === packageId);
      target.enabledProductTypes = [...productTypes];
      return {
        packageId,
        enabledProductTypes: [...productTypes],
        eligibleCount: 5,
        targetedCount: 0,
        updatedCount: 0,
        failedCount: 0,
      };
    });

    const view = render(<AdminLensPackagesPage />);
    expect(screen.queryByText('Enable on all frames')).not.toBeInTheDocument();
    expect(
      screen.getByText(/enable them for Eyeglasses, Sunglasses, or Contact Lenses/i)
    ).toBeInTheDocument();

    // Open dropdown for Anti-Glare Premium (initially ['eyeglasses'])
    await user.click(screen.getByRole('button', { name: 'Enable Anti-Glare Premium for product types' }));
    let dropdown = screen.getByRole('group', { name: 'Enable Anti-Glare Premium for' });
    expect(within(dropdown).getByLabelText('Eyeglasses')).toBeChecked();
    expect(within(dropdown).getByLabelText('Sunglasses')).not.toBeChecked();
    expect(within(dropdown).getByLabelText('Contact Lenses')).not.toBeChecked();

    // Select Sunglasses and Contact Lenses as well, then Apply
    await user.click(within(dropdown).getByLabelText('Sunglasses'));
    await user.click(within(dropdown).getByLabelText('Contact Lenses'));
    await user.click(within(dropdown).getByRole('button', { name: 'Apply' }));

    await waitFor(() =>
      expect(mocks.updateProductTypes).toHaveBeenCalledWith('anti-glare', [
        'eyeglasses',
        'sunglasses',
        'contact-lenses',
      ])
    );
    expect(mocks.toastSuccess).toHaveBeenCalledWith(
      'Enabled "Anti-Glare Premium" for Eyeglasses, Sunglasses, Contact Lenses.'
    );
    expect(screen.queryByRole('group', { name: 'Enable Anti-Glare Premium for' })).not.toBeInTheDocument();

    // Re-render to simulate page refresh with persisted settings and reopen dropdown
    view.rerender(<AdminLensPackagesPage />);
    await user.click(screen.getByRole('button', { name: 'Enable Anti-Glare Premium for product types' }));
    dropdown = screen.getByRole('group', { name: 'Enable Anti-Glare Premium for' });
    expect(within(dropdown).getByLabelText('Eyeglasses')).toBeChecked();
    expect(within(dropdown).getByLabelText('Sunglasses')).toBeChecked();
    expect(within(dropdown).getByLabelText('Contact Lenses')).toBeChecked();

    // Deselect Eyeglasses without affecting Sunglasses or Contact Lenses
    await user.click(within(dropdown).getByLabelText('Eyeglasses'));
    await user.click(within(dropdown).getByRole('button', { name: 'Apply' }));

    await waitFor(() =>
      expect(mocks.updateProductTypes).toHaveBeenCalledWith('anti-glare', [
        'sunglasses',
        'contact-lenses',
      ])
    );
  });

  it('keeps dropdown open and shows error toast if updating product types fails', async () => {
    const user = userEvent.setup();
    mocks.data = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
    mocks.updateProductTypes.mockRejectedValueOnce(new Error('Network timeout'));

    render(<AdminLensPackagesPage />);
    await user.click(screen.getByRole('button', { name: 'Enable BLU Thin for product types' }));
    const dropdown = screen.getByRole('group', { name: 'Enable BLU Thin for' });
    await user.click(within(dropdown).getByLabelText('Sunglasses'));
    await user.click(within(dropdown).getByRole('button', { name: 'Apply' }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith('Network timeout'));
    expect(screen.getByRole('group', { name: 'Enable BLU Thin for' })).toBeInTheDocument();
  });
});
