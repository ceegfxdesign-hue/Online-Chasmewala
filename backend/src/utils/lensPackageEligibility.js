import { LENS_PACKAGE_PRODUCT_TYPES } from '../constants/frameLenses.js';

const INELIGIBLE_CONTACT_KINDS = new Set(['solution', 'accessory']);
const COMPATIBLE_CONTACT_KINDS = new Set(['clear', 'color']);

/**
 * Resolve the canonical product-type identifier (`eyeglasses`, `sunglasses`,
 * `contact-lenses`, or another category slug) for a product document.
 */
export function resolveProductType(product) {
  const categorySlug = String(product?.category?.slug || '').trim().toLowerCase();
  if (categorySlug === 'contact-lenses' || product?.contactLens?.kind) {
    return 'contact-lenses';
  }
  if (categorySlug === 'sunglasses') {
    return 'sunglasses';
  }
  if (categorySlug === 'eyeglasses') {
    return 'eyeglasses';
  }
  return categorySlug || null;
}

/**
 * Determine whether a product is eligible for lens package assignments.
 * Solutions, contact-lens accessories, and general store accessories are excluded.
 */
export function isProductEligibleForLensPackages(product) {
  const productType = resolveProductType(product);
  if (productType === 'contact-lenses') {
    const kind = product?.contactLens?.kind;
    if (!kind) return true;
    return COMPATIBLE_CONTACT_KINDS.has(kind);
  }
  if (productType === 'eyeglasses' || productType === 'sunglasses') {
    return !INELIGIBLE_CONTACT_KINDS.has(product?.contactLens?.kind) && !product?.contactLens?.kind;
  }
  return false;
}

/**
 * Return the deduplicated product-type identifiers enabled for a lens package.
 * Pre-migration packages without `enabledProductTypes` default to `['eyeglasses']`
 * so existing frame packages are never automatically enabled for contact lenses.
 */
export function getPackageEnabledProductTypes(pack) {
  if (Array.isArray(pack?.enabledProductTypes)) {
    return [...new Set(pack.enabledProductTypes.filter((type) => LENS_PACKAGE_PRODUCT_TYPES.includes(type)))];
  }
  return ['eyeglasses'];
}

/**
 * Check whether `pack` is active, compatible with `product`, and enabled either
 * via the product's individual override list or its product-type assignment.
 */
export function isPackageAllowedForProduct(pack, product) {
  if (!pack || pack.isActive === false) return false;
  if (!isProductEligibleForLensPackages(product)) return false;

  const customList = product?.availableLensPackages;
  if (Array.isArray(customList) && customList.length > 0) {
    return customList.includes(pack.id);
  }

  const productType = resolveProductType(product);
  if (!productType) return false;
  return getPackageEnabledProductTypes(pack).includes(productType);
}
