import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { ContactLensConfigurator } from './ContactLensConfigurator';
import { normalizeFrameLenses } from '@/lib/frameLenses';

describe('ContactLensConfigurator lens packages', () => {
  it('shows only active, compatible lens packages enabled for contact-lenses and applies price, ribbon, warranty, and MRP', () => {
    const onChange = vi.fn();
    const config = normalizeFrameLenses();
    config.packages = [
      {
        ...config.packages[0],
        id: 'eye-only-pack',
        name: 'Eyeglasses Only Pack',
        enabledProductTypes: ['eyeglasses'],
      },
      {
        ...config.packages[1],
        id: 'cl-hydra',
        name: 'Hydra Comfort Coating',
        price: 300,
        mrp: 500,
        ribbonText: 'Best Value',
        ribbonColor: 'blue',
        warranty: '30-Day Care',
        powerTypes: ['single-vision', 'zero-power'],
        enabledProductTypes: ['contact-lenses'],
      },
      {
        ...config.packages[2],
        id: 'cl-zero-only',
        name: 'Cosmetic UV Tint',
        price: 200,
        powerTypes: ['zero-power'],
        enabledProductTypes: ['contact-lenses'],
      },
    ];

    render(
      <ContactLensConfigurator
        product={{
          _id: 'cl-1',
          price: 800,
          mrp: 1000,
          category: { slug: 'contact-lenses' },
          contactLens: {
            kind: 'clear',
            powerModes: ['with-power', 'zero-power'],
            packOptions: [{ label: '6 lenses/box', units: 6, price: 800, mrp: 1000 }],
          },
        }}
        frameLensConfiguration={config}
        onChange={onChange}
        onGalleryImages={vi.fn()}
      />
    );

    // Eyeglasses-only and zero-power-only packages should not appear under With Power
    expect(screen.queryByText('Eyeglasses Only Pack')).not.toBeInTheDocument();
    expect(screen.queryByText('Cosmetic UV Tint')).not.toBeInTheDocument();

    // Compatible contact-lens package renders ribbon, warranty, and pricing
    expect(screen.getByRole('button', { name: 'Select Hydra Comfort Coating' })).toBeInTheDocument();
    expect(screen.getByText('Best Value')).toBeInTheDocument();
    expect(screen.getByText('30-Day Care')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Select Hydra Comfort Coating' }));

    const lastCall = onChange.mock.calls.at(-1)[0];
    expect(lastCall).toMatchObject({
      packageId: 'cl-hydra',
      price: 300,
      type: 'contact-clear-with-power-0-0:cl-hydra',
    });

    // Switching to Zero Power shows zero-power-compatible package too
    fireEvent.click(screen.getByRole('button', { name: 'Zero Power' }));
    expect(screen.getByRole('button', { name: 'Select Cosmetic UV Tint' })).toBeInTheDocument();
  });

  it('never shows lens packages on contact-lens solutions or accessories', () => {
    const config = normalizeFrameLenses();
    config.packages[0].enabledProductTypes = ['contact-lenses'];

    render(
      <ContactLensConfigurator
        product={{
          _id: 'sol-1',
          price: 250,
          mrp: 300,
          category: { slug: 'contact-lenses' },
          contactLens: {
            kind: 'solution',
            powerModes: ['zero-power'],
            packOptions: [{ label: '120 ml', units: 1, price: 250, mrp: 300 }],
          },
        }}
        frameLensConfiguration={config}
        onChange={vi.fn()}
        onGalleryImages={vi.fn()}
      />
    );

    expect(screen.queryByText('Lens packages')).not.toBeInTheDocument();
    expect(screen.queryByText('Anti-Glare Premium')).not.toBeInTheDocument();
  });
});
