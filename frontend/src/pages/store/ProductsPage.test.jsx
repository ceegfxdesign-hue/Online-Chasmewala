import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import ProductsPage from './ProductsPage';
import { resetVisitSeed } from '@/lib/visitSeed';

const mocks = vi.hoisted(() => ({
  productQueries: [],
  items: [
    { _id: 'p1', name: 'Aura Frame', slug: 'aura-frame', price: 1299, mrp: 2499, images: ['/a.jpg'], variants: [], stock: 5 },
    { _id: 'p2', name: 'Solar Frame', slug: 'solar-frame', price: 1899, mrp: 2999, images: ['/b.jpg'], variants: [], stock: 5 },
  ],
}));

vi.mock('@/features/products/productApi', () => ({
  useGetProductsQuery: (params) => {
    mocks.productQueries.push(params);
    return {
      data: { items: mocks.items, meta: { page: Number(params.page) || 1, totalPages: 3, total: 30 } },
      isFetching: false,
      isError: false,
    };
  },
  useGetProductFacetsQuery: () => ({
    data: { brands: [{ value: 'chasme-aura', label: 'Chasme Aura', count: 10 }], frameShape: [], frameType: [], frameMaterial: [] },
  }),
}));

vi.mock('@/hooks/useMediaQuery', () => ({ useMediaQuery: () => false }));
vi.mock('@/contexts/ToastContext', () => ({ useToast: () => ({ success: vi.fn(), error: vi.fn() }) }));

function makeStore() {
  return configureStore({
    reducer: {
      auth: () => ({ user: null, token: null }),
      wishlist: () => ({ items: [] }),
      compare: () => ({ items: [] }),
    },
  });
}

function renderProducts(initialEntry = '/products') {
  return render(
    <Provider store={makeStore()}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[initialEntry]}>
          <ProductsPage />
        </MemoryRouter>
      </HelmetProvider>
    </Provider>
  );
}

describe('ProductsPage default random ordering', () => {
  beforeEach(() => {
    mocks.productQueries.length = 0;
    resetVisitSeed('visit-seed-1');
    window.scrollTo = vi.fn();
  });

  it('uses random ordering by default with a stable visit seed across filter drawer opens and pagination', async () => {
    renderProducts('/products?category=sunglasses');

    expect(screen.getByLabelText('Sort products')).toHaveValue('random');
    expect(mocks.productQueries[0]).toMatchObject({
      category: 'sunglasses',
      page: 1,
      limit: 12,
      sort: 'random',
      seed: 'visit-seed-1',
    });

    // Opening mobile filter drawer should keep the same seed and not change ordering
    fireEvent.click(screen.getByRole('button', { name: /Filters/ }));
    expect(mocks.productQueries.at(-1).seed).toBe('visit-seed-1');

    // Applying a filter while on default sort keeps the same visit seed and random sort
    const menCheckbox = await screen.findByLabelText('Men', {}, { timeout: 5000 });
    fireEvent.click(menCheckbox);
    expect(mocks.productQueries.at(-1)).toMatchObject({
      category: 'sunglasses',
      gender: 'men',
      sort: 'random',
      seed: 'visit-seed-1',
    });

    // Pagination preserves the same visit seed
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(mocks.productQueries.at(-1)).toMatchObject({
      category: 'sunglasses',
      gender: 'men',
      page: '2',
      sort: 'random',
      seed: 'visit-seed-1',
    });

    // Explicit sort overrides default random sort
    fireEvent.change(screen.getByLabelText('Sort products'), { target: { value: 'price-asc' } });
    expect(mocks.productQueries.at(-1)).toMatchObject({
      sort: 'price-asc',
    });
    expect(mocks.productQueries.at(-1).seed).toBeUndefined();

    // Switching back to Featured (random) restores default random sort with same visit seed
    fireEvent.change(screen.getByLabelText('Sort products'), { target: { value: 'random' } });
    expect(mocks.productQueries.at(-1)).toMatchObject({
      category: 'sunglasses',
      gender: 'men',
      sort: 'random',
      seed: 'visit-seed-1',
    });

    // Clearing all filters returns to default random sort with same visit seed
    fireEvent.click(screen.getAllByRole('button', { name: 'Clear all' })[0]);
    expect(screen.getByLabelText('Sort products')).toHaveValue('random');
    expect(mocks.productQueries.at(-1)).toMatchObject({
      page: 1,
      sort: 'random',
      seed: 'visit-seed-1',
    });
  }, 15000);

  it('respects an explicit sort specified in the URL', () => {
    renderProducts('/products?sort=newest');
    expect(screen.getByLabelText('Sort products')).toHaveValue('newest');
    expect(mocks.productQueries[0]).toMatchObject({ sort: 'newest', page: 1, limit: 12 });
    expect(mocks.productQueries[0].seed).toBeUndefined();
  });

  it('rotates the visit seed on a new visit or full refresh', () => {
    renderProducts('/products');
    const firstSeed = mocks.productQueries.at(-1).seed;
    resetVisitSeed();
    renderProducts('/products');
    const secondSeed = mocks.productQueries.at(-1).seed;
    expect(secondSeed).toBeTruthy();
    expect(secondSeed).not.toBe(firstSeed);
  });
});
