import { useState } from 'react';
import { FiBox, FiEdit2, FiPlus, FiTrash2 } from 'react-icons/fi';
import { Button, EmptyState, Pagination, Select, Skeleton } from '@/components/ui';
import { AdminFilterBar } from '@/components/admin/AdminFilterBar';
import { ProductEditorModal } from '@/components/admin/ProductEditorModal';
import { useGetAdminBrandsQuery } from '@/features/admin/adminApi';
import {
  useCreateProductMutation,
  useDeleteProductMutation,
  useGetAdminProductsQuery,
  useGetCategoriesQuery,
  useUpdateProductMutation,
} from '@/features/products/productApi';
import { useAdminQueryState } from '@/hooks/useAdminQueryState';
import { useToast } from '@/contexts/ToastContext';
import { useGetFrameLensConfigurationQuery } from '@/features/settings/settingsApi';
import { normalizeFrameLenses } from '@/lib/frameLenses';
import { formatPrice, extractErrorMessage } from '@/lib/format';

const STOCK_OPTIONS = [
  { value: '', label: 'All stock levels' },
  { value: 'in_stock', label: 'In stock' },
  { value: 'low_stock', label: 'Low stock' },
  { value: 'out_of_stock', label: 'Out of stock' },
];

const PUBLISHED_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'true', label: 'Published' },
  { value: 'false', label: 'Unpublished' },
];

/** Complete product administration page, including the PDP configuration editor. */
export function AdminProductsPage() {
  const {
    page,
    search,
    searchDraft,
    filters,
    hasActiveFilters,
    setSearchDraft,
    setPage,
    setFilter,
    applySearch,
    clearAll,
  } = useAdminQueryState({ category: '', brand: '', stockStatus: '', isActive: '' });

  const { data: lensConfiguration, isError: lensError, isLoading: lensesLoading } = useGetFrameLensConfigurationQuery();
  const { data, isLoading, isFetching, isError, error, refetch } = useGetAdminProductsQuery({
    page,
    limit: 20,
    ...(search ? { search } : {}),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.brand ? { brand: filters.brand } : {}),
    ...(filters.stockStatus ? { stockStatus: filters.stockStatus } : {}),
    ...(filters.isActive ? { isActive: filters.isActive } : {}),
  });
  const { data: categories = [] } = useGetCategoriesQuery();
  const { data: brandsData } = useGetAdminBrandsQuery({ limit: 100 });
  const brands = brandsData?.items || [];
  const [create] = useCreateProductMutation();
  const [update] = useUpdateProductMutation();
  const [remove] = useDeleteProductMutation();
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const products = data?.items || [];
  const meta = data?.meta;

  const save = async (body) => {
    setSaving(true);
    try {
      if (editing?._id) await update({ id: editing._id, ...body }).unwrap();
      else await create(body).unwrap();
    } finally {
      setSaving(false);
    }
  };

  const destroy = async (product) => {
    if (!window.confirm(`Delete ${product.name}? This cannot be undone.`)) return;
    try {
      await remove(product._id).unwrap();
      toast.success('Product deleted');
    } catch (error) {
      toast.error(extractErrorMessage(error, 'Unable to delete product'));
    }
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3 text-navy-900">Products</h1>
          <p className="mt-1 text-sm text-navy-500">Create and manage everything customers see on a product detail page.</p>
        </div>
        <Button leftIcon={<FiPlus />} onClick={() => setEditing({})}>Add product</Button>
      </div>

      <AdminFilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        onSearchSubmit={applySearch}
        searchPlaceholder="Search by product name, SKU, brand or category"
        searchAriaLabel="Search products"
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearAll}
      >
        <Select
          aria-label="Filter products by category"
          containerClassName="w-full sm:w-44"
          value={filters.category}
          options={[
            { value: '', label: 'All categories' },
            ...categories.map((cat) => ({ value: cat._id, label: cat.name })),
          ]}
          onChange={(event) => setFilter('category', event.target.value)}
        />
        <Select
          aria-label="Filter products by brand"
          containerClassName="w-full sm:w-44"
          value={filters.brand}
          options={[
            { value: '', label: 'All brands' },
            ...brands.map((brand) => ({ value: brand._id, label: brand.name })),
          ]}
          onChange={(event) => setFilter('brand', event.target.value)}
        />
        <Select
          aria-label="Filter products by stock availability"
          containerClassName="w-full sm:w-44"
          value={filters.stockStatus}
          options={STOCK_OPTIONS}
          onChange={(event) => setFilter('stockStatus', event.target.value)}
        />
        <Select
          aria-label="Filter products by published status"
          containerClassName="w-full sm:w-40"
          value={filters.isActive}
          options={PUBLISHED_OPTIONS}
          onChange={(event) => setFilter('isActive', event.target.value)}
        />
      </AdminFilterBar>

      {isLoading ? (
        <div className="space-y-3"><Skeleton className="h-20" /><Skeleton className="h-52" /></div>
      ) : isError ? (
        <EmptyState
          icon={<FiBox />}
          title="Products could not be loaded"
          description={extractErrorMessage(error, 'Check the backend connection and try again.')}
          action={<Button onClick={refetch}>Try again</Button>}
        />
      ) : products.length ? (
        <>
          <div className="relative overflow-x-auto rounded-2xl bg-surface shadow-card">
            {isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-brand-500" />}
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-navy-100 text-xs uppercase tracking-wide text-navy-400">
                <tr><th className="px-4 py-3 font-semibold">Product</th><th className="px-4 py-3 font-semibold">SKU</th><th className="px-4 py-3 font-semibold">Price</th><th className="px-4 py-3 font-semibold">Stock</th><th className="px-4 py-3 font-semibold">Published</th><th className="px-4 py-3 font-semibold">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {products.map((product) => (
                  <tr key={product._id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy-900">{product.name}</p>
                      <p className="mt-0.5 text-xs text-navy-400">
                        {[product.brand?.name, product.category?.name, `${product.variants?.length || 0} colours · ${product.frameSize || 'standard'} fit`]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-navy-500">{product.sku}</td>
                    <td className="px-4 py-3">{formatPrice(product.price)}</td>
                    <td className="px-4 py-3">{product.stock}</td>
                    <td className="px-4 py-3">{product.isActive ? 'Yes' : 'No'}</td>
                    <td className="px-4 py-3"><div className="flex gap-2"><Button size="icon" variant="ghost" aria-label={`Edit ${product.name}`} onClick={() => setEditing(product)}><FiEdit2 /></Button><Button size="icon" variant="ghost" aria-label={`Delete ${product.name}`} onClick={() => destroy(product)}><FiTrash2 /></Button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && (
            <Pagination
              className="mt-6"
              page={meta.page}
              totalPages={meta.totalPages}
              onChange={setPage}
            />
          )}
        </>
      ) : (
        <EmptyState
          title="No products found"
          description={hasActiveFilters ? 'Try clearing or adjusting your current search and filters.' : 'Create your first product to start building the catalogue.'}
          action={
            hasActiveFilters ? (
              <Button variant="secondary" onClick={clearAll}>Clear filters</Button>
            ) : (
              <Button onClick={() => setEditing({})}>Add product</Button>
            )
          }
        />
      )}

      <ProductEditorModal
        product={editing}
        lensPackages={normalizeFrameLenses(lensConfiguration).packages}
        lensPackagesUnavailable={lensError || lensesLoading}
        categories={categories}
        brands={brands}
        saving={saving}
        onClose={() => setEditing(null)}
        onSave={save}
      />
    </div>
  );
}

export default AdminProductsPage;
