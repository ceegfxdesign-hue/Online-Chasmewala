import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import ProductDetailsPage from './ProductDetailsPage';
import { DEFAULT_FRAME_LENSES } from '@/lib/frameLenses';

const mocks = vi.hoisted(() => ({
  product: null,
  lensConfig: null,
}));

vi.mock('@/features/products/productApi', () => ({
  useGetProductBySlugQuery: () => ({ data: mocks.product, isLoading: false, isError: false }),
  useGetRelatedProductsQuery: () => ({ data: [] }),
}));

vi.mock('@/features/cart/cartApi', () => ({
  useGetOffersQuery: () => ({ data: [] }),
}));

vi.mock('@/features/settings/settingsApi', () => ({
  useGetFrameLensConfigurationQuery: () => ({ data: mocks.lensConfig }),
}));

vi.mock('@/components/product/ReviewsSection', () => ({
  ReviewsSection: () => <div data-testid="reviews-section" />,
}));

vi.mock('@/components/product/PincodeChecker', () => ({
  PincodeChecker: () => <div data-testid="pincode-checker" />,
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }),
}));

function makeStore() {
  return configureStore({
    reducer: {
      wishlist: () => ({ items: [] }),
      recentlyViewed: () => ({ items: [] }),
    },
  });
}

function renderPage(slug = 'test-frame') {
  return render(
    <Provider store={makeStore()}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[`/products/${slug}`]}>
          <Routes>
            <Route path="/products/:slug" element={<ProductDetailsPage />} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    </Provider>
  );
}

describe('ProductDetailsPage lens drawer thumbnail', () => {
  beforeEach(() => {
    mocks.lensConfig = structuredClone(DEFAULT_FRAME_LENSES);
    mocks.lensConfig.packages[0].enabledProductTypes = ['eyeglasses', 'sunglasses'];
  });

  it('passes resolved variant and primary images into the Select Lens Type drawer for eyeglasses and sunglasses', async () => {
    mocks.product = {
      _id: '65f000000000000000000001',
      name: 'Test Frame Alpha',
      slug: 'test-frame-alpha',
      price: 1500,
      mrp: 2500,
      discountPercent: 40,
      stock: 5,
      frameSize: 'medium',
      category: { _id: 'cat1', name: 'Eyeglasses', slug: 'eyeglasses' },
      brand: { _id: 'br1', name: 'Chasme Aura', slug: 'chasme-aura' },
      images: ['oc-product-image://65f000000000000000000001@mainhash/0'],
      variants: [
        {
          _id: 'v0',
          color: 'Matte Black',
          colorHex: '#111827',
          images: ['oc-product-variant-image://65f000000000000000000001@v0hash/0/0'],
        },
        {
          _id: 'v1',
          color: 'Crystal Blue',
          colorHex: '#3b82f6',
          images: ['oc-product-variant-image://65f000000000000000000001@v1hash/1/0'],
        },
      ],
    };

    const view = renderPage('test-frame-alpha');

    // Open Select Lenses with default colour variant (Matte Black)
    fireEvent.click(screen.getByRole('button', { name: 'Select Lenses' }));
    let drawer = await screen.findByRole('dialog', { name: 'Select Lens Type' });
    let drawerImg = within(drawer).getByRole('img', { name: 'Test Frame Alpha' });
    expect(drawerImg).toHaveAttribute(
      'src',
      expect.stringMatching(/\/products\/media\/65f000000000000000000001%40v0hash\/variant\/0\/0$/)
    );

    // Close drawer, select second colour variant (Crystal Blue), reopen drawer
    fireEvent.click(within(drawer).getByRole('button', { name: 'Close panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Crystal Blue' }));
    fireEvent.click(screen.getByRole('button', { name: 'Select Lenses' }));

    drawer = await screen.findByRole('dialog', { name: 'Select Lens Type' });
    drawerImg = within(drawer).getByRole('img', { name: 'Test Frame Alpha' });
    expect(drawerImg).toHaveAttribute(
      'src',
      expect.stringMatching(/\/products\/media\/65f000000000000000000001%40v1hash\/variant\/1\/0$/)
    );

    // Verify sunglasses with no variant images falls back to primary product image
    mocks.product = {
      ...mocks.product,
      _id: '65f000000000000000000002',
      name: 'Solar Shade Pro',
      slug: 'solar-shade-pro',
      category: { _id: 'cat2', name: 'Sunglasses', slug: 'sunglasses' },
      images: ['oc-product-image://65f000000000000000000002@sunhash/0'],
      variants: [{ _id: 'sv0', color: 'Gold', colorHex: '#d4af37', images: [] }],
    };

    view.rerender(
      <Provider store={makeStore()}>
        <HelmetProvider>
          <MemoryRouter initialEntries={['/products/solar-shade-pro']}>
            <Routes>
              <Route path="/products/:slug" element={<ProductDetailsPage />} />
            </Routes>
          </MemoryRouter>
        </HelmetProvider>
      </Provider>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Select Lenses' }));
    drawer = await screen.findByRole('dialog', { name: 'Select Lens Type' });
    drawerImg = within(drawer).getByRole('img', { name: 'Solar Shade Pro' });
    expect(drawerImg).toHaveAttribute(
      'src',
      expect.stringMatching(/\/products\/media\/65f000000000000000000002%40sunhash\/0$/)
    );
  });
});
