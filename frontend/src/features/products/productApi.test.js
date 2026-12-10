import { beforeEach, describe, expect, it, vi } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { baseApi } from '@/services/baseApi';
import { productApi, resetRandomSortSupport } from './productApi';

const mocks = vi.hoisted(() => ({
  api: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: mocks.api,
  normalizeError: (err) => ({
    status: err.response?.status,
    message: err.response?.data?.message || err.message || 'Something went wrong',
    errors: err.response?.data?.errors || [],
  }),
}));

function makeStore() {
  return configureStore({
    reducer: { [baseApi.reducerPath]: baseApi.reducer },
    middleware: (getDefault) => getDefault().concat(baseApi.middleware),
  });
}

describe('productApi.getProducts', () => {
  beforeEach(() => {
    mocks.api.mockReset();
    resetRandomSortSupport();
  });

  it('returns products directly when random sort is supported', async () => {
    mocks.api.mockResolvedValueOnce({
      data: {
        data: [{ _id: 'p1', name: 'Frame 1' }],
        meta: { page: 1, limit: 12, total: 1 },
      },
    });

    const store = makeStore();
    const res = await store.dispatch(
      productApi.endpoints.getProducts.initiate({
        category: 'eyeglasses',
        page: 1,
        limit: 12,
        sort: 'random',
        seed: 'visit-1',
      })
    );

    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(res.data).toEqual({
      items: [{ _id: 'p1', name: 'Frame 1' }],
      meta: { page: 1, limit: 12, total: 1 },
    });
  });

  it('falls back without sort/seed when backend rejects sort=random with 422', async () => {
    mocks.api
      .mockRejectedValueOnce({
        response: {
          status: 422,
          data: {
            success: false,
            message: 'Validation failed',
            errors: [
              {
                field: 'sort',
                message: "Invalid enum value. Expected 'relevance' | 'newest' | 'price-asc' | 'price-desc' | 'rating' | 'popular' | 'discount', received 'random'",
              },
            ],
          },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [{ _id: 'p2', name: 'Goldstar Classic Amber' }],
          meta: { page: 1, limit: 12, total: 82 },
        },
      });

    const store = makeStore();
    const res = await store.dispatch(
      productApi.endpoints.getProducts.initiate({
        category: 'eyeglasses',
        page: 1,
        limit: 12,
        sort: 'random',
        seed: 'visit-1',
      })
    );

    expect(mocks.api).toHaveBeenCalledTimes(2);
    expect(mocks.api).toHaveBeenNthCalledWith(1, {
      url: '/products',
      method: 'get',
      data: undefined,
      params: { category: 'eyeglasses', page: 1, limit: 12, sort: 'random', seed: 'visit-1' },
    });
    expect(mocks.api).toHaveBeenNthCalledWith(2, {
      url: '/products',
      method: 'get',
      data: undefined,
      params: { category: 'eyeglasses', page: 1, limit: 12 },
    });
    expect(res.data).toEqual({
      items: [{ _id: 'p2', name: 'Goldstar Classic Amber' }],
      meta: { page: 1, limit: 12, total: 82 },
    });

    // Subsequent queries remember the fallback so they do not re-send sort=random.
    mocks.api.mockResolvedValueOnce({
      data: {
        data: [{ _id: 'p3', name: 'Goldstar Classic Black' }],
        meta: { page: 2, limit: 12, total: 82 },
      },
    });
    const nextRes = await store.dispatch(
      productApi.endpoints.getProducts.initiate({
        category: 'eyeglasses',
        page: 2,
        limit: 12,
        sort: 'random',
        seed: 'visit-1',
      })
    );
    expect(mocks.api).toHaveBeenCalledTimes(3);
    expect(mocks.api).toHaveBeenNthCalledWith(3, {
      url: '/products',
      method: 'get',
      data: undefined,
      params: { category: 'eyeglasses', page: 2, limit: 12 },
    });
    expect(nextRes.data.items).toEqual([{ _id: 'p3', name: 'Goldstar Classic Black' }]);
  });

  it('does not retry on unrelated 422 or server errors', async () => {
    mocks.api.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          success: false,
          message: 'Validation failed',
          errors: [{ field: 'faceShape', message: 'Invalid enum value' }],
        },
      },
    });

    const store = makeStore();
    const res = await store.dispatch(
      productApi.endpoints.getProducts.initiate({
        category: 'eyeglasses',
        faceShape: 'invalid',
        sort: 'random',
        seed: 'visit-1',
      })
    );

    expect(mocks.api).toHaveBeenCalledTimes(1);
    expect(res.isError).toBe(true);
    expect(res.error.status).toBe(422);
  });
});
