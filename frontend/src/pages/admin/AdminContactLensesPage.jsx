import { useState } from 'react';
import { FiEdit2, FiPackage, FiPlus, FiTrash2 } from 'react-icons/fi';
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

const FILTERS = [
  ['all', 'All contact products'],
  ['clear', 'Clear contacts'],
  ['color', 'Colour contacts'],
  ['solution', 'Solutions'],
  ['accessory', 'Accessories'],
];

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

export default function AdminContactLensesPage() {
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
  } = useAdminQueryState({ kind: 'all', brand: '', stockStatus: '', isActive: '' });

  const { data: lensConfiguration, isError: lensError, isLoading: lensesLoading } = useGetFrameLensConfigurationQuery();
  const { data: categories = [] } = useGetCategoriesQuery();
  const { data: brandsData } = useGetAdminBrandsQuery({ limit: 100 });
  const brands = brandsData?.items || [];
  const contactCategory = categories.find((category) => category.slug === 'contact-lenses');

  const { data, isLoading, isFetching, isError, error, refetch } = useGetAdminProductsQuery({
    page,
    limit: 20,
    category: contactCategory?._id || 'contact-lenses',
    ...(filters.kind !== 'all' ? { contactLensKind: filters.kind } : {}),
    ...(search ? { search } : {}),
    ...(filters.brand ? { brand: filters.brand } : {}),
    ...(filters.stockStatus ? { stockStatus: filters.stockStatus } : {}),
    ...(filters.isActive ? { isActive: filters.isActive } : {}),
  });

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
      toast.success('Contact-lens product deleted');
    } catch (error) {
      toast.error(extractErrorMessage(error, 'Unable to delete this product'));
    }
  };

  const newProduct = () => {
    if (!contactCategory) {
      toast.error('Create a Contact Lenses category first, then return here.');
      return;
    }
    setEditing({});
  };

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-h3 text-navy-900">Contact Lenses</h1>
          <p className="mt-1 text-sm text-navy-500">Manage clear and colour contacts, solutions, accessories, packs, colours and prescription choices.</p>
        </div>
        <Button leftIcon={<FiPlus />} onClick={newProduct}>Add contact lens</Button>
      </div>

      {!contactCategory && !isLoading && <div className="mb-5 rounded-xl border border-warning/30 bg-warning/10 px-4 py-3 text-sm text-navy-700">The “Contact Lenses” category is not available yet. Add it under Categories before adding products here.</div>}
      <div className="mb-5 flex flex-wrap gap-2">
        {FILTERS.map(([value, label]) => (
          <button
            key={value}
            type="button"
            onClick={() => setFilter('kind', value)}
            className={`rounded-full px-3 py-2 text-sm font-medium transition-colors ${filters.kind === value ? 'bg-brand-500 text-white' : 'border border-navy-200 bg-surface text-navy-600 hover:bg-navy-50'}`}
          >
            {label}
          </button>
        ))}
      </div>

      <AdminFilterBar
        searchValue={searchDraft}
        onSearchChange={setSearchDraft}
        onSearchSubmit={applySearch}
        searchPlaceholder="Search by product name, SKU, brand or category"
        searchAriaLabel="Search contact lens products"
        hasActiveFilters={hasActiveFilters}
        onClearFilters={clearAll}
      >
        <Select
          aria-label="Filter contact lenses by brand"
          containerClassName="w-full sm:w-44"
          value={filters.brand}
          options={[
            { value: '', label: 'All brands' },
            ...brands.map((brand) => ({ value: brand._id, label: brand.name })),
          ]}
          onChange={(event) => setFilter('brand', event.target.value)}
        />
        <Select
          aria-label="Filter contact lenses by stock availability"
          containerClassName="w-full sm:w-44"
          value={filters.stockStatus}
          options={STOCK_OPTIONS}
          onChange={(event) => setFilter('stockStatus', event.target.value)}
        />
        <Select
          aria-label="Filter contact lenses by published status"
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
          icon={<FiPackage />}
          title="Contact lenses could not be loaded"
          description={extractErrorMessage(error, 'Check the backend connection and try again.')}
          action={<Button onClick={refetch}>Try again</Button>}
        />
      ) : products.length ? (
        <>
          <div className="relative overflow-x-auto rounded-2xl bg-surface shadow-card">
            {isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-brand-500" />}
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-navy-100 text-xs uppercase tracking-wide text-navy-400">
                <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Pack / quantity</th><th className="px-4 py-3">Price</th><th className="px-4 py-3">Stock</th><th className="px-4 py-3">Published</th><th className="px-4 py-3">Actions</th></tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {products.map((product) => (
                  <tr key={product._id}>
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy-900">{product.name}</p>
                      <p className="mt-0.5 text-xs text-navy-400">
                        {[product.sku, product.brand?.name].filter(Boolean).join(' · ')}
                      </p>
                    </td>
                    <td className="px-4 py-3 capitalize text-navy-600">{product.contactLens?.kind || 'clear'} contacts</td>
                    <td className="px-4 py-3 text-navy-600">{product.contactLens?.packOptions?.[0]?.label || (product.contactLens?.lensesPerBox ? `${product.contactLens.lensesPerBox} lenses/box` : '—')}</td>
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
          icon={<FiPackage />}
          title={hasActiveFilters ? 'No matching contact-lens products' : 'No contact-lens products yet'}
          description={hasActiveFilters ? 'Try clearing or adjusting your search and filters.' : 'Add clear contacts, colour contacts, solutions, or accessories for the contact-lens catalogue.'}
          action={
            hasActiveFilters ? (
              <Button variant="secondary" onClick={clearAll}>Clear filters</Button>
            ) : (
              <Button onClick={newProduct}>Add contact lens</Button>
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
        contactLensMode
        fixedCategoryId={contactCategory?._id}
      />
    </div>
  );
}
