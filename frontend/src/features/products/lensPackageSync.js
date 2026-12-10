import { api } from '@/services/api';
import { baseApi } from '@/services/baseApi';
import { store } from '@/store/store';

const MAX_FRAME_PACKAGES = 24;
const BATCH_SIZE = 5;

function isFrameCandidate(product, packageId) {
  if (!product?._id) return false;
  if (product.contactLens?.kind) return false;
  if (String(product.category?.name || '').trim().toLowerCase() === 'contact lenses') return false;
  const list = product.availableLensPackages;
  // Frames with an empty list already allow every active, compatible package.
  if (!Array.isArray(list) || list.length === 0) return false;
  if (list.includes(packageId) || list.length >= MAX_FRAME_PACKAGES) return false;
  return true;
}

/**
 * Persist product-type assignments (`eyeglasses`, `sunglasses`, `contact-lenses`)
 * for a lens package and sync eligible products that maintain custom lists.
 */
export async function updatePackageProductTypes(packageId, productTypes) {
  const uniqueTypes = [...new Set(productTypes || [])];
  const res = await api.post('/products/admin/enable-lens-package', {
    packageId,
    productTypes: uniqueTypes,
  });
  const data = res.data?.data || {};
  store.dispatch(
    baseApi.util.invalidateTags([
      'Admin',
      { type: 'Product', id: 'LIST' },
      { type: 'Product', id: 'ADMIN_LIST' },
    ])
  );
  return {
    packageId: data.packageId || packageId,
    enabledProductTypes: data.enabledProductTypes || uniqueTypes,
    eligibleCount: data.eligibleCount || 0,
    targetedCount: data.targetedCount || 0,
    updatedCount: data.updatedCount || 0,
    failedCount: 0,
  };
}

/**
 * Legacy helper: add `packageId` to every non-contact-lens frame that currently
 * restricts `availableLensPackages` to a custom list and does not yet include it.
 */
export async function enablePackageOnAllFrames(packageId) {
  try {
    const res = await api.post('/products/admin/enable-lens-package', { packageId });
    const data = res.data?.data || {};
    store.dispatch(
      baseApi.util.invalidateTags([
        { type: 'Product', id: 'LIST' },
        { type: 'Product', id: 'ADMIN_LIST' },
      ])
    );
    return {
      targetedCount: data.targetedCount || 0,
      updatedCount: data.updatedCount || 0,
      failedCount: 0,
    };
  } catch (error) {
    if (error?.status !== 404) {
      throw error;
    }
  }

  const candidates = [];
  let page = 1;
  let hasNext = true;

  while (hasNext) {
    const res = await api.get('/products/admin', { params: { page, limit: 100 } });
    const items = res.data?.data || [];
    const meta = res.data?.meta;
    items.forEach((product) => {
      if (isFrameCandidate(product, packageId)) {
        candidates.push(product);
      }
    });
    hasNext = Boolean(meta?.hasNextPage) && items.length > 0;
    page += 1;
  }

  const updatedIds = [];
  let failedCount = 0;

  for (let i = 0; i < candidates.length; i += BATCH_SIZE) {
    const batch = candidates.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((product) =>
        api.patch(`/products/${product._id}`, {
          availableLensPackages: [...product.availableLensPackages, packageId],
        })
      )
    );
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        updatedIds.push(batch[index]._id);
      } else {
        failedCount += 1;
      }
    });
  }

  if (updatedIds.length > 0) {
    store.dispatch(
      baseApi.util.invalidateTags([
        { type: 'Product', id: 'LIST' },
        { type: 'Product', id: 'ADMIN_LIST' },
        ...updatedIds.map((id) => ({ type: 'Product', id })),
      ])
    );
  }

  return {
    targetedCount: candidates.length,
    updatedCount: updatedIds.length,
    failedCount,
  };
}
