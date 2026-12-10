import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enablePackageOnAllFrames, updatePackageProductTypes } from './lensPackageSync';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  post: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    get: mocks.get,
    patch: mocks.patch,
    post: mocks.post,
  },
}));

vi.mock('@/store/store', () => ({
  store: {
    dispatch: mocks.dispatch,
  },
}));

describe('updatePackageProductTypes', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.patch.mockReset();
    mocks.post.mockReset();
    mocks.dispatch.mockReset();
  });

  it('sends deduplicated product-type identifiers and invalidates admin & product caches', async () => {
    mocks.post.mockResolvedValueOnce({
      data: {
        data: {
          packageId: 'anti-glare',
          enabledProductTypes: ['eyeglasses', 'sunglasses'],
          eligibleCount: 14,
          targetedCount: 2,
          updatedCount: 2,
        },
      },
    });

    const result = await updatePackageProductTypes('anti-glare', [
      'eyeglasses',
      'sunglasses',
      'eyeglasses',
    ]);

    expect(mocks.post).toHaveBeenCalledWith('/products/admin/enable-lens-package', {
      packageId: 'anti-glare',
      productTypes: ['eyeglasses', 'sunglasses'],
    });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      packageId: 'anti-glare',
      enabledProductTypes: ['eyeglasses', 'sunglasses'],
      eligibleCount: 14,
      targetedCount: 2,
      updatedCount: 2,
      failedCount: 0,
    });
  });
});

describe('enablePackageOnAllFrames (legacy fallback)', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.patch.mockReset();
    mocks.post.mockReset();
    mocks.dispatch.mockReset();
  });

  it('uses the single bulk endpoint when supported', async () => {
    mocks.post.mockResolvedValueOnce({
      data: { data: { targetedCount: 40, updatedCount: 40 } },
    });

    const result = await enablePackageOnAllFrames('jermany-blu-plus');

    expect(mocks.post).toHaveBeenCalledWith('/products/admin/enable-lens-package', {
      packageId: 'jermany-blu-plus',
    });
    expect(mocks.get).not.toHaveBeenCalled();
    expect(mocks.patch).not.toHaveBeenCalled();
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ targetedCount: 40, updatedCount: 40, failedCount: 0 });
  });

  it('falls back to batched PATCH across pages when bulk endpoint returns 404', async () => {
    mocks.post.mockRejectedValueOnce({ status: 404 });
    mocks.get
      .mockResolvedValueOnce({
        data: {
          data: [
            { _id: 'f1', availableLensPackages: ['anti-glare', 'blu-screen'], category: { name: 'Eyeglasses' } },
            { _id: 'f2', availableLensPackages: [], category: { name: 'Eyeglasses' } },
            { _id: 'c1', availableLensPackages: ['anti-glare'], contactLens: { kind: 'clear' }, category: { name: 'Contact Lenses' } },
          ],
          meta: { hasNextPage: true },
        },
      })
      .mockResolvedValueOnce({
        data: {
          data: [
            { _id: 'f3', availableLensPackages: ['anti-glare', 'jermany-blu-plus'], category: { name: 'Sunglasses' } },
            { _id: 'f4', availableLensPackages: ['blu-screen'], category: { name: 'Eyeglasses' } },
          ],
          meta: { hasNextPage: false },
        },
      });
    mocks.patch.mockResolvedValue({ data: { success: true } });

    const result = await enablePackageOnAllFrames('jermany-blu-plus');

    expect(mocks.get).toHaveBeenCalledTimes(2);
    expect(mocks.patch).toHaveBeenCalledTimes(2);
    expect(mocks.patch).toHaveBeenCalledWith('/products/f1', {
      availableLensPackages: ['anti-glare', 'blu-screen', 'jermany-blu-plus'],
    });
    expect(mocks.patch).toHaveBeenCalledWith('/products/f4', {
      availableLensPackages: ['blu-screen', 'jermany-blu-plus'],
    });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
    expect(result).toEqual({ targetedCount: 2, updatedCount: 2, failedCount: 0 });
  });

  it('counts partial failures in fallback mode without throwing', async () => {
    mocks.post.mockRejectedValueOnce({ status: 404 });
    mocks.get.mockResolvedValueOnce({
      data: {
        data: [
          { _id: 'f1', availableLensPackages: ['anti-glare'], category: { name: 'Eyeglasses' } },
          { _id: 'f2', availableLensPackages: ['blu-screen'], category: { name: 'Eyeglasses' } },
        ],
        meta: { hasNextPage: false },
      },
    });
    mocks.patch
      .mockResolvedValueOnce({ data: { success: true } })
      .mockRejectedValueOnce(new Error('Network error'));

    const result = await enablePackageOnAllFrames('jermany-blu-plus');
    expect(result).toEqual({ targetedCount: 2, updatedCount: 1, failedCount: 1 });
    expect(mocks.dispatch).toHaveBeenCalledTimes(1);
  });
});
