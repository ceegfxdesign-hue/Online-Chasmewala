import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { vi, it, expect } from 'vitest';
import CheckoutPage from './CheckoutPage';

const mocks = vi.hoisted(() => ({
  merge: vi.fn(),
  quote: vi.fn(),
  place: vi.fn(),
  intent: vi.fn(),
}));
vi.mock('@/features/cart/cartApi', () => ({
  useMergeCartMutation: () => [mocks.merge],
  useQuoteOrderMutation: () => [mocks.quote],
  usePlaceOrderMutation: () => [mocks.place, {}],
  useCreatePaymentIntentMutation: () => [mocks.intent, {}],
}));
vi.mock('@/features/settings/settingsApi', () => ({ useGetShippingSettingsQuery: () => ({}) }));
vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ error: vi.fn(), success: vi.fn() }),
}));
const resolved = (value) => ({ unwrap: async () => value });
function setup() {
  const address = {
    fullName: 'Test Customer',
    phone: '9000000000',
    line1: 'Test street',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411001',
  };
  const state = {
    auth: { user: { addresses: [address] } },
    cart: { items: [{ productId: 'frame', price: 1000, quantity: 1, lensOption: { price: 100 } }] },
  };
  const store = configureStore({ reducer: () => state });
  mocks.merge.mockReturnValue(resolved({ items: [{ _id: 'row' }] }));
  render(
    <Provider store={store}>
      <HelmetProvider>
        <MemoryRouter>
          <CheckoutPage />
        </MemoryRouter>
      </HelmetProvider>
    </Provider>
  );
}
it('requires review of a higher server quote and passes the reviewed revision for COD', async () => {
  mocks.quote.mockReturnValue(
    resolved({
      quoteId: 'reviewed',
      pricing: { subtotal: 1250, total: 1250, discount: 0, tax: 0, shippingFee: 0 },
      items: [{ _id: 'row', quantity: 1, unitPrice: 1250 }],
    })
  );
  mocks.place.mockReturnValue({
    unwrap: async () => {
      throw { status: 409, message: 'Price changed' };
    },
  });
  setup();
  const confirm = await screen.findByRole('checkbox');
  const button = screen.getByRole('button', { name: /Place Order/ });
  expect(button).toBeDisabled();
  fireEvent.click(confirm);
  fireEvent.click(screen.getByLabelText(/Cash on Delivery/));
  fireEvent.click(button);
  await waitFor(() =>
    expect(mocks.place).toHaveBeenCalledWith(
      expect.objectContaining({ quoteId: 'reviewed', paymentMethod: 'cod' })
    )
  );
  await waitFor(() => expect(mocks.quote).toHaveBeenCalledTimes(2));
  expect(button).toBeDisabled();
});
it('blocks payment if checkout validation fails', async () => {
  mocks.quote.mockReturnValue({
    unwrap: async () => {
      throw new Error('Unsupported power');
    },
  });
  setup();
  expect(await screen.findByRole('alert')).toHaveTextContent('Unsupported power');
  expect(screen.getByRole('button', { name: /Place Order/ })).toBeDisabled();
});

it('requotes delivery changes without uploading the cart again', async () => {
  mocks.merge.mockClear();
  mocks.quote.mockReset().mockReturnValue(
    resolved({
      quoteId: 'delivery',
      pricing: { subtotal: 1100, total: 1100, discount: 0, tax: 0, shippingFee: 0 },
      items: [{ _id: 'row', quantity: 1, unitPrice: 1100 }],
    })
  );
  setup();
  await waitFor(() => expect(mocks.quote).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByText('Express'));
  await waitFor(() => expect(mocks.quote).toHaveBeenCalledTimes(2));
  expect(mocks.merge).toHaveBeenCalledOnce();
});
