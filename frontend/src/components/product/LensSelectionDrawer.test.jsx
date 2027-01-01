import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { LensSelectionDrawer } from './LensSelectionDrawer';
import { DEFAULT_FRAME_LENSES, normalizeFrameLenses, powerChoices } from '@/lib/frameLenses';
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ error: vi.fn() }) }));
const post = vi.hoisted(() => vi.fn());
vi.mock('@/services/api', () => ({ api: { post } }));
const response = (powerPrice = 0, packagePrice = 0) => ({
  data: {
    data: {
      framePrice: 2000,
      modePrice: 0,
      packagePrice,
      powerPrice,
      lensPrice: powerPrice + packagePrice,
      unitPrice: 2000 + powerPrice + packagePrice,
      charges: [],
    },
  },
});
const configured = () => {
  const config = structuredClone(DEFAULT_FRAME_LENSES);
  for (const field of config.prescriptionFields.filter((f) =>
    ['sph', 'cyl', 'add'].includes(f.key)
  )) {
    field.ranges = field.powerTypes.map((powerType) => ({
      min: field.min,
      max: field.max,
      price: 0,
      powerType,
      isActive: true,
    }));
  }
  return config;
};
const select = (label, value) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openManual = async () => {
  await click(/With Power/);
  await click('Select Anti-Glare Premium');
  await screen.findByRole('table');
};
const setup = (configuration, extra = {}) => {
  post
    .mockReset()
    .mockImplementation(async (_, body) => response(0, body.packageId === 'blu-thin' ? 1200 : 0));
  const onComplete = vi.fn(),
    onClose = vi.fn();
  render(
    <LensSelectionDrawer
      open
      onClose={onClose}
      onComplete={onComplete}
      configuration={configuration}
      product={{ _id: 'frame' }}
      framePrice={2000}
      {...extra}
    />
  );
  return { onComplete, onClose };
};
const click = async (name) => {
  const button = await screen.findByRole('button', { name });
  if (name === 'Add to Cart') await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
};
describe('frame lens wizard', () => {
  it('auto advances without Step 1 footer and requires a manual prescription', async () => {
    const { onComplete, onClose } = setup(configured());
    await click(/With Power/);
    expect(screen.queryByRole('button', { name: 'Continue' })).not.toBeInTheDocument();
    await click(/High Power/);
    expect(screen.queryByRole('button', { name: /Anti-Glare Premium/ })).not.toBeInTheDocument();
    await click('Select BLU Thin');
    expect(screen.getByText(/total:/i)).toHaveTextContent('3,200');

    await screen.findByRole('button', { name: /Enter power manually/ });
    expect(screen.queryByText(/Submit power later/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
    screen
      .getAllByLabelText(/SPH/)
      .forEach((field) => fireEvent.change(field, { target: { value: '0' } }));
    fireEvent.change(screen.getByLabelText(/PD/), { target: { value: '60' } });
    await click('Add to Cart');
    expect(onComplete).toHaveBeenCalledWith(
      expect.objectContaining({
        lensOption: expect.objectContaining({
          baseType: 'single-vision',
          packageId: 'blu-thin',
          price: 1200,
        }),
        prescription: expect.objectContaining({ method: 'manual' }),
      })
    );
    expect(onClose).toHaveBeenCalled();
  });
  it('uses custom fields, validates required values and preserves both eyes', async () => {
    const config = configured();
    config.powerTypes[0].label = 'Custom power';
    config.prescriptionFields = [
      config.prescriptionFields[0],
      {
        key: 'custom',
        label: 'Custom',
        fieldType: 'dropdown',
        min: 0,
        max: 1,
        step: 0.5,
        scope: 'per-eye',
        required: true,
        isActive: true,
        powerTypes: [],
      },
    ];
    const { onComplete } = setup(config);
    await click(/Custom power/);
    await click('Select Anti-Glare Premium');
    await click(/Enter power manually/);
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
    screen
      .getAllByLabelText(/SPH/)
      .forEach((field) => fireEvent.change(field, { target: { value: '0' } }));
    const fields = screen.getAllByLabelText(/Custom/);
    fields.forEach((field) => fireEvent.change(field, { target: { value: '0.5' } }));
    await click('Add to Cart');
    expect(onComplete.mock.calls[0][0].prescription.values).toEqual({
      'rightEye:sph': '0',
      'leftEye:sph': '0',
      'rightEye:custom': '0.5',
      'leftEye:custom': '0.5',
    });
  });
  it('links optional fields, requires Axis and excludes hidden values after unlinking', async () => {
    const { onComplete } = setup(configured());
    await openManual();
    expect(screen.queryByLabelText(/Right Eye.*CYL/)).toBeNull();
    const submit = screen.getByRole('button', { name: 'Add to Cart' });
    select(/Right Eye.*SPH/, '-2.5');
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/same power/));
    expect(screen.getByLabelText(/Left Eye.*SPH/)).toBeDisabled();
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(screen.getByLabelText(/cylindrical power/));
    await waitFor(() => expect(submit).toBeEnabled());
    select(/Right Eye.*CYL/, '0');
    await waitFor(() => expect(submit).toBeEnabled());
    select(/Right Eye.*CYL/, '-0.25');
    expect(submit).toBeDisabled();
    select(/Right Eye.*Axis/, '90');
    expect(screen.getByLabelText(/Left Eye.*Axis/)).toHaveValue('90');
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(screen.getByLabelText(/same power/));
    select(/Left Eye.*SPH/, '2.5');
    select(/Left Eye.*Axis/, '');
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText(/cylindrical power/));
    await click('Add to Cart');
    const rx = onComplete.mock.calls[0][0].prescription;
    expect(rx.values).toEqual({ 'rightEye:sph': '-2.5', 'leftEye:sph': '2.5' });
    expect(rx.leftEye).not.toHaveProperty('cyl');
  }, 15000);
  it('restores saved values, formats signed choices and retains both drafts', async () => {
    setup(configured(), {
      selectedPrescription: {
        method: 'manual',
        values: { 'rightEye:sph': '+2.50' },
        leftEye: { sph: '0.00', cyl: '-0.25', axis: '12' },
      },
    });
    await openManual();
    expect(screen.getByLabelText(/cylindrical power/)).toBeChecked();
    expect(screen.getByLabelText(/Left Eye.*Axis/)).toHaveValue('12');
    expect(screen.getByLabelText(/Right Eye.*SPH/).selectedOptions[0].text).toBe('+2.50');
    expect(screen.getByLabelText(/Left Eye.*SPH/).selectedOptions[0].text).toBe('0.00');
    await click(/^Upload prescription/);
    fireEvent.change(screen.getByLabelText('Upload prescription file'), {
      target: { files: [new File(['sample'], 'eye.pdf', { type: 'application/pdf' })] },
    });
    await screen.findByText('eye.pdf');
    await click(/Enter power manually/);
    expect(screen.getByLabelText(/Left Eye.*CYL/)).toHaveValue('-0.25');
    await click(/^Upload prescription/);
    expect(screen.getByText('eye.pdf')).toBeInTheDocument();
  }, 15000);
  it('uses only the latest server charge when requests resolve out of order', async () => {
    const config = configured();
    config.prescriptionFields = config.prescriptionFields.slice(0, 1);
    const sph = config.prescriptionFields[0];
    sph.ranges = [
      { min: -1, max: 0, price: 0, powerType: 'single-vision' },
      { min: 0.25, max: 1, price: 100, powerType: 'single-vision' },
    ];
    setup(config);
    await openManual();
    expect(screen.queryByLabelText(/cylindrical power/)).toBeNull();
    expect(screen.getByLabelText(/Right Eye.*SPH/).options).toHaveLength(10);
    let release;
    post
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            release = resolve;
          })
      )
      .mockResolvedValueOnce(response(200));
    select(/Right Eye.*SPH/, '0.25');
    select(/Left Eye.*SPH/, '0');
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    select(/Left Eye.*SPH/, '0.25');
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
    await screen.findByText(/2,200/);
    release(response(100));
    await waitFor(() => expect(screen.getByText(/2,200/)).toBeInTheDocument());
    expect(post.mock.calls[1][1].prescription.values['leftEye:sph']).toBe('0.25');
  });
  it('limits numeric powers to the selected package and configured increment', async () => {
    const config = configured();
    const powerType = 'single-vision';
    const packageId = 'anti-glare';
    Object.assign(config.prescriptionFields[0], {
      fieldType: 'number', min: -30, max: 10, step: 0.5,
      ranges: [
        { powerType, packageId, min: -25, max: -24, price: 500 },
        { powerType, packageId, min: 1, max: 1, price: 300 },
        { powerType, packageId, min: 2, max: 2, price: 300, isActive: false },
        { powerType, packageId: 'blu-screen', min: 0, max: 0, price: 100 },
      ],
    });
    setup(config);
    await openManual();
    expect(Array.from(screen.getByLabelText(/Right Eye.*SPH/).options, (o) => o.value))
      .toEqual(['', '-25', '-24.5', '-24', '1']);
  });
  it('blocks manual submissions without configured SPH prices', async () => {
    setup();
    await openManual();
    expect(screen.getByLabelText(/Right Eye.*SPH/).options).toHaveLength(1);
    expect(screen.getByText(/Manual entry is unavailable/)).toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
  });
  it('allows frame only without a package or prescription', async () => {
    const { onComplete } = setup();
    await click(/Frame Only/);
    await screen.findByText('No prescription required for this selection.');
    await click('Add to Cart');
    expect(onComplete.mock.calls[0][0].lensOption.baseType).toBe('frame-only');
    expect(onComplete.mock.calls[0][0].prescription).toBeUndefined();
  });
  it('reads and retains an uploaded prescription', async () => {
    const { onComplete } = setup();
    await click(/With Power/);
    await click('Select Anti-Glare Premium');
    await click(/^Upload prescription/);
    fireEvent.change(screen.getByLabelText('Upload prescription file'), {
      target: { files: [new File(['sample'], 'eye.pdf', { type: 'application/pdf' })] },
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeEnabled());
    await click('Add to Cart');
    expect(onComplete.mock.calls[0][0].prescription.fileData).toMatch(
      /^data:application\/pdf;base64,/
    );
  });
  it('restricts packages per frame while empty restrictions allow all active compatible packages', async () => {
    setup(undefined, { availableLensPackages: ['blu-screen'] });
    await click(/With Power/);
    expect(
      await screen.findByRole('button', { name: 'Select BLU Screen Protection' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Select Anti-Glare Premium' })
    ).not.toBeInTheDocument();
    await click(/All/);
    expect(screen.queryByRole('button', { name: 'Select BLU Thin' })).not.toBeInTheDocument();
  });
  it('supports zero power without prescription and opens explanatory help', async () => {
    const { onComplete } = setup(undefined, { availableLensPackages: [] });
    await click(/Learn more/);
    expect(screen.getByRole('dialog', { name: 'About power types' })).toBeInTheDocument();
    await click('Close dialog');
    await click(/Zero Power/);
    await click('Select Anti-Glare Premium');
    await screen.findByText('No prescription required for this selection.');
    await click('Add to Cart');
    expect(onComplete.mock.calls[0][0].prescription).toBeUndefined();
  });
  it('does not accept a legacy submit-later selection', async () => {
    setup(undefined, { selectedPrescription: { method: 'later' } });
    await click(/With Power/);
    await click('Select Anti-Glare Premium');
    await screen.findByRole('button', { name: /Enter power manually/ });
    expect(screen.getByRole('button', { name: 'Add to Cart' })).toBeDisabled();
  });
  it('generates inclusive quarter-power values and preserves empty configuration lists', () => {
    expect(powerChoices(DEFAULT_FRAME_LENSES.prescriptionFields[0])).toHaveLength(161);
    expect(normalizeFrameLenses({ packages: [] }).packages).toEqual([]);
  });
  it('opens package details and selects that lens into the prescription step', async () => {
    setup();
    await click(/With Power/);
    const buttons = await screen.findAllByRole('button', { name: 'View Details >' });
    fireEvent.click(buttons[0]);
    expect(await screen.findByText('Top Benefits')).toBeInTheDocument();
    await click('Select This Lens');
    expect(await screen.findByRole('button', { name: /Enter power manually/ })).toBeInTheDocument();
    expect(screen.queryByText('Top Benefits')).not.toBeInTheDocument();
  });

  it('shows only active packages enabled for the respective productType (eyeglasses vs sunglasses)', async () => {
    const config = normalizeFrameLenses();
    config.packages = [
      { ...config.packages[0], enabledProductTypes: ['eyeglasses'] },
      { ...config.packages[1], enabledProductTypes: ['sunglasses'] },
      { ...config.packages[2], enabledProductTypes: ['sunglasses'], isActive: false },
    ];
    setup(config, { productType: 'sunglasses', availableLensPackages: [] });
    await click(/With Power/);
    expect(
      await screen.findByRole('button', { name: 'Select BLU Screen Protection' })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Select Anti-Glare Premium' })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select BLU Thin' })).not.toBeInTheDocument();
  });

  it('resolves uploaded product and variant image references, stays visible across all 3 steps, and falls back on error', async () => {
    const { rerender } = render(
      <LensSelectionDrawer
        open
        onClose={vi.fn()}
        onComplete={vi.fn()}
        framePrice={2000}
        frameName="Test Aviator"
        frameImage="oc-product-variant-image://65f000000000000000000001@abc123/1/0"
        product={{
          _id: '65f000000000000000000001',
          images: ['oc-product-image://65f000000000000000000001@def456/0'],
        }}
      />
    );

    // Step 0: Power Type - resolves variant reference and uses object-contain
    let img = screen.getByRole('img', { name: 'Test Aviator' });
    expect(img).toHaveAttribute(
      'src',
      expect.stringMatching(/\/products\/media\/65f000000000000000000001%40abc123\/variant\/1\/0$/)
    );
    expect(img).toHaveClass('object-contain');

    // Step 1: Lenses - thumbnail remains visible
    await click(/With Power/);
    expect(screen.getByRole('img', { name: 'Test Aviator' })).toBeInTheDocument();

    // Step 2: Add Power - thumbnail remains visible
    await click('Select Anti-Glare Premium');
    img = screen.getByRole('img', { name: 'Test Aviator' });
    expect(img).toBeInTheDocument();

    // If variant image fails to load, falls back to primary product image
    fireEvent.error(img);
    img = await screen.findByRole('img', { name: 'Test Aviator' });
    expect(img).toHaveAttribute(
      'src',
      expect.stringMatching(/\/products\/media\/65f000000000000000000001%40def456\/0$/)
    );

    // If fallback also fails, renders accessible fallback without broken <img>
    fireEvent.error(img);
    expect(
      screen.getByRole('img', { name: 'Test Aviator preview unavailable' })
    ).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Test Aviator' })).not.toBeInTheDocument();

    // Re-rendering with missing images renders the fallback cleanly
    rerender(
      <LensSelectionDrawer
        open
        onClose={vi.fn()}
        onComplete={vi.fn()}
        framePrice={2000}
        frameName="No Image Frame"
      />
    );
    expect(
      screen.getByRole('img', { name: 'No Image Frame preview unavailable' })
    ).toBeInTheDocument();
  });
});
