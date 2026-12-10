import { beforeEach, describe, expect, it, vi } from 'vitest';
import { enablePackageOnAllFrames } from './lensPackageSync';

const mocks = vi.hoisted(() => ({
  get: vi.fn(),
  patch: vi.fn(),
  dispatch: vi.fn(),
}));

vi.mock('@/services/api', () => ({
  api: {
    get: mocks.get,
    patch: mocks.patch,
  },
}));

vi.mock('@/store/store', () => ({
  store: {
    dispatch: mocks.dispatch,
  },
}));

describe('enablePackageOnAllFrames', () => {
  beforeEach(() => {
    mocks.get.mockReset();
    mocks.patch.mockReset();
    mocks.dispatch.mockReset();
  });

  it('adds the package only to frames with restricted lists missing it, across pages', async () => {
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

  it('counts partial failures without throwing', async () => {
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
