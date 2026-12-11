import { useEffect, useState } from 'react';
import { Helmet } from 'react-helmet-async';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { FiAlertTriangle, FiCheck, FiEdit2, FiPlus, FiSearch, FiTrash2 } from 'react-icons/fi';
import { Button, Card, CardBody, EmptyState, Input, Modal, Pagination, Select, Skeleton, Textarea } from '@/components/ui';
import { useDebounce } from '@/hooks/useDebounce';
import { useToast } from '@/contexts/ToastContext';
import { formatDate, formatPrice, extractErrorMessage } from '@/lib/format';
import { useCreateProductMutation, useDeleteProductMutation, useGetAdminProductsQuery, useUpdateProductMutation } from '@/features/products/productApi';
import { useGetBrandsQuery, useGetCategoriesQuery } from '@/features/products/productApi';
import AdminOrdersPage from '@/pages/admin/AdminOrdersPage';
import {
  useCreateAdminBannerMutation, useCreateAdminCouponMutation, useCreateBrandMutation, useCreateCategoryMutation, useDeleteAdminBannerMutation,
  useDeleteAdminCouponMutation, useDeleteBrandMutation, useDeleteCategoryMutation, useGetAdminBannersQuery, useGetAdminCouponsQuery,
  useGetAdminReturnsQuery, useGetAdminReviewsQuery, useGetAdminUsersQuery, useGetCategorySplitQuery, useGetDashboardQuery,
  useGetLowStockQuery, useGetOrderStatusQuery, useGetRevenueQuery, useGetSalesReportQuery, useGetSettingsQuery, useModerateReviewMutation,
  useSetUserActiveMutation, useSetUserRoleMutation, useUpdateAdminBannerMutation, useUpdateAdminCouponMutation,
  useUpdateAdminReturnMutation, useUpdateBrandMutation, useUpdateCategoryMutation, useUpdateSettingsMutation,
} from '@/features/admin/adminApi';

const colors = ['#087F7B', '#0B1428', '#C9A45C', '#526174', '#D95C55'];
const title = (name) => <Helmet><title>{name} · Admin · Online Chasmewala</title></Helmet>;
const Page = ({ name, children, action }) => <>{title(name)}<div className="mb-6 flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-h3 text-navy-900">{name}</h1><p className="mt-1 text-sm text-navy-500">Manage your store’s {name.toLowerCase()}.</p></div>{action}</div>{children}</>;
const Loading = () => <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-48" /></div>;
const Table = ({ columns, rows, render, empty = 'Nothing to show yet.', searchPlaceholder, searchAriaLabel, getSearchText }) => {
  const [search, setSearch] = useState('');
  const normalizedSearch = search.trim().toLowerCase();
  const visibleRows = normalizedSearch
    ? rows.filter((row) => String(getSearchText ? getSearchText(row) : JSON.stringify(row)).toLowerCase().includes(normalizedSearch))
    : rows;
  if (!rows.length) return <EmptyState title={empty} />;
  return <>
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <div className="w-full max-w-md"><Input value={search} onChange={(event) => setSearch(event.target.value)} leftIcon={<FiSearch />} placeholder={searchPlaceholder || `Search ${columns.slice(0, 3).join(', ').toLowerCase()}`} aria-label={searchAriaLabel || `Search ${columns.join(', ')}`} /></div>
      {search && <Button type="button" variant="ghost" onClick={() => setSearch('')}>Clear</Button>}
    </div>
    {visibleRows.length ? (
      <div className="overflow-x-auto rounded-2xl bg-surface shadow-card"><table className="w-full min-w-[650px] text-left text-sm"><thead className="border-b border-navy-100 text-xs uppercase tracking-wide text-navy-400"><tr>{columns.map((column) => <th key={column} className="px-4 py-3 font-semibold">{column}</th>)}</tr></thead><tbody className="divide-y divide-navy-100">{visibleRows.map(render)}</tbody></table></div>
    ) : (
      <EmptyState title="No matching results" description={`No matching results for “${search.trim()}”.`} action={<Button variant="secondary" onClick={() => setSearch('')}>Clear search</Button>} />
    )}
  </>;
};
const StatusSelect = ({ value, options, onChange }) => <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-lg border border-navy-200 bg-surface px-2 py-1 text-xs font-medium text-navy-700 focus:border-brand-500 focus:outline-none">{options.map((o) => <option key={o} value={o}>{o.replaceAll('_', ' ')}</option>)}</select>;

export function DashboardPage() {
  const { data: stats, isLoading } = useGetDashboardQuery();
  const { data: revenue = [] } = useGetRevenueQuery('30d'); const { data: categories = [] } = useGetCategorySplitQuery('30d'); const { data: statuses = [] } = useGetOrderStatusQuery();
  if (isLoading) return <Loading />;
  const cards = [['Revenue', formatPrice(stats?.revenue || 0)], ['Orders', stats?.orders || 0], ['Customers', stats?.customers || 0], ['Products', stats?.products || 0], ['Pending orders', stats?.pendingOrders || 0], ['Low stock', stats?.lowStockCount || 0]];
  return <><Page name="Dashboard" /><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{cards.map(([label, value]) => <Card key={label}><CardBody><p className="text-sm text-navy-500">{label}</p><p className="mt-2 text-h3 text-navy-900">{value}</p></CardBody></Card>)}</div><div className="mt-6 grid gap-6 xl:grid-cols-2"><Chart title="Revenue (last 30 days)"><LineChart data={revenue}><CartesianGrid stroke="#D9E1E8" /><XAxis dataKey="date" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={(v) => formatPrice(v)} /><Line type="monotone" dataKey="revenue" stroke="#087F7B" strokeWidth={3} dot={false} /></LineChart></Chart><Chart title="Order status"><PieChart><Pie data={statuses} dataKey="count" nameKey="status" outerRadius={100} label>{statuses.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}</Pie><Tooltip /></PieChart></Chart><Chart title="Revenue by category"><BarChart data={categories}><CartesianGrid stroke="#D9E1E8" /><XAxis dataKey="name" tick={{ fontSize: 11 }} /><YAxis tick={{ fontSize: 11 }} /><Tooltip formatter={(v) => formatPrice(v)} /><Bar dataKey="revenue" fill="#0B1428" radius={[5, 5, 0, 0]} /></BarChart></Chart></div></>;
}
const Chart = ({ title: heading, children }) => <Card><CardBody><h2 className="mb-4 font-semibold text-navy-900">{heading}</h2><div className="h-72"><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div></CardBody></Card>;

export function OrdersPage() {
  return <AdminOrdersPage />;
}

function CatalogPage({ kind }) {
  const isCategory = kind === 'Category';
  const { data: categories = [], isLoading: catsLoading, isError: catsError, error: catsErrObj, refetch: refetchCats } = useGetCategoriesQuery(undefined, { skip: !isCategory });
  const { data: brands = [], isLoading: brandsLoading, isError: brandsError, error: brandsErrObj, refetch: refetchBrands } = useGetBrandsQuery(undefined, { skip: isCategory });
  const [createCategory] = useCreateCategoryMutation();
  const [createBrand] = useCreateBrandMutation();
  const [updateCategory] = useUpdateCategoryMutation();
  const [updateBrand] = useUpdateBrandMutation();
  const [deleteCategory] = useDeleteCategoryMutation();
  const [deleteBrand] = useDeleteBrandMutation();
  const create = isCategory ? createCategory : createBrand;
  const update = isCategory ? updateCategory : updateBrand;
  const remove = isCategory ? deleteCategory : deleteBrand;
  const [editing, setEditing] = useState(null);
  const toast = useToast();
  const rows = isCategory ? categories : brands;

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form);
    body.name = (body.name || '').trim();
    if (!body.name) {
      toast.error(`${kind} name is required`);
      return;
    }
    body.order = Number(body.order || 0);
    body.isActive = form.get('isActive') === 'on';
    body.isFeatured = form.get('isFeatured') === 'on';
    if (body.description) body.description = body.description.trim();
    if (isCategory) {
      if (body.image) body.image = body.image.trim();
    } else {
      if (body.logo) body.logo = body.logo.trim();
    }
    try {
      if (editing?._id) await update({ id: editing._id, ...body }).unwrap();
      else await create(body).unwrap();
      toast.success(`${kind} saved`);
      setEditing(null);
    } catch (e) {
      toast.error(extractErrorMessage(e, `Unable to save ${kind}`));
    }
  };

  const handleRemove = async (item) => {
    if (!window.confirm(`Delete ${kind.toLowerCase()} "${item.name}"? This cannot be undone.`)) return;
    try {
      await remove(item._id).unwrap();
      toast.success(`${kind} deleted`);
    } catch (err) {
      toast.error(extractErrorMessage(err, `Unable to delete ${kind}`));
    }
  };

  return (
    <Page name={`${kind}s`} action={<Button leftIcon={<FiPlus />} onClick={() => setEditing({})}>Add {kind}</Button>}>
      {catsLoading || brandsLoading ? (
        <Loading />
      ) : catsError || brandsError ? (
        <EmptyState
          title={`${kind}s could not be loaded`}
          description={extractErrorMessage(catsErrObj || brandsErrObj, 'Check the backend connection and try again.')}
          action={<Button onClick={isCategory ? refetchCats : refetchBrands}>Try again</Button>}
        />
      ) : (
        <>
          <Table
            columns={[kind, 'Slug', 'Order', 'Status', 'Actions']}
            rows={rows}
            searchPlaceholder={isCategory ? 'Search category name' : 'Search by brand name'}
            searchAriaLabel={`Search ${kind.toLowerCase()}s`}
            getSearchText={(item) => item.name}
            render={(x) => (
              <tr key={x._id}>
                <td className="px-4 py-3 font-medium">{x.name}</td>
                <td className="px-4 py-3 text-navy-500">{x.slug}</td>
                <td className="px-4 py-3">{x.order}</td>
                <td className="px-4 py-3">{x.isActive ? 'Active' : 'Hidden'}</td>
                <td className="flex gap-2 px-4 py-3">
                  <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(x)}><FiEdit2 /></Button>
                  <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => handleRemove(x)}><FiTrash2 /></Button>
                </td>
              </tr>
            )}
          />
          <Modal open={editing !== null} onClose={() => setEditing(null)} title={`${editing?._id ? 'Edit' : 'Add'} ${kind}`}>
            <form onSubmit={submit} className="space-y-4">
              <Input name="name" label="Name" defaultValue={editing?.name} required />
              <Input name="description" label="Description" defaultValue={editing?.description} />
              <Input name={isCategory ? 'image' : 'logo'} label="Image URL" defaultValue={isCategory ? editing?.image : editing?.logo} />
              <Input name="order" type="number" label="Display order" defaultValue={editing?.order || 0} />
              <label className="flex gap-2 text-sm"><input name="isActive" type="checkbox" defaultChecked={editing?.isActive !== false} /> Active</label>
              <label className="flex gap-2 text-sm"><input name="isFeatured" type="checkbox" defaultChecked={editing?.isFeatured} /> Featured</label>
              <Button type="submit" fullWidth>Save {kind}</Button>
            </form>
          </Modal>
        </>
      )}
    </Page>
  );
}
export const CategoriesPage = () => <CatalogPage kind="Category" />;

const BRAND_STATUS_OPTIONS = [
  { value: '', label: 'All statuses' },
  { value: 'true', label: 'Active' },
  { value: 'false', label: 'Inactive' },
];

export function BrandsPage() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300).trim();
  const [appliedSearch, setAppliedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    setAppliedSearch(debouncedSearch);
  }, [debouncedSearch]);

  const { data: brands = [], isLoading, isFetching, isError, error, refetch } = useGetBrandsQuery({
    includeInactive: true,
    ...(appliedSearch ? { search: appliedSearch } : {}),
    ...(statusFilter ? { isActive: statusFilter } : {}),
  });
  const [createBrand] = useCreateBrandMutation();
  const [updateBrand] = useUpdateBrandMutation();
  const [deleteBrand] = useDeleteBrandMutation();
  const [editing, setEditing] = useState(null);
  const toast = useToast();
  const hasFilters = Boolean(search || appliedSearch || statusFilter);

  const clearFilters = () => {
    setSearch('');
    setAppliedSearch('');
    setStatusFilter('');
  };

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form);
    body.name = (body.name || '').trim();
    if (!body.name) {
      toast.error('Brand name is required');
      return;
    }
    body.order = Number(body.order || 0);
    body.isActive = form.get('isActive') === 'on';
    body.isFeatured = form.get('isFeatured') === 'on';
    if (body.description) body.description = body.description.trim();
    if (body.logo) body.logo = body.logo.trim();
    try {
      if (editing?._id) await updateBrand({ id: editing._id, ...body }).unwrap();
      else await createBrand(body).unwrap();
      toast.success('Brand saved');
      setEditing(null);
    } catch (e) {
      toast.error(extractErrorMessage(e, 'Unable to save Brand'));
    }
  };

  const handleRemove = async (item) => {
    if (!window.confirm(`Delete brand "${item.name}"? This cannot be undone.`)) return;
    try {
      await deleteBrand(item._id).unwrap();
      toast.success('Brand deleted');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to delete Brand'));
    }
  };

  return (
    <Page name="Brands" action={<Button leftIcon={<FiPlus />} onClick={() => setEditing({})}>Add Brand</Button>}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full max-w-md">
          <Input
            value={search}
            onChange={(event) => {
              const nextValue = event.target.value;
              setSearch(nextValue);
              if (!nextValue.trim() && appliedSearch) {
                setAppliedSearch('');
              }
            }}
            leftIcon={<FiSearch />}
            placeholder="Search by brand name"
            aria-label="Search brands"
          />
        </div>
        <Select
          aria-label="Filter brands by status"
          containerClassName="w-full sm:w-44"
          value={statusFilter}
          options={BRAND_STATUS_OPTIONS}
          onChange={(event) => setStatusFilter(event.target.value)}
        />
        {hasFilters && (
          <Button type="button" variant="ghost" onClick={clearFilters}>
            Clear
          </Button>
        )}
      </div>
      {isLoading ? (
        <Loading />
      ) : isError ? (
        <EmptyState
          title="Brands could not be loaded"
          description={extractErrorMessage(error, 'Check the backend connection and try again.')}
          action={<Button onClick={refetch}>Try again</Button>}
        />
      ) : brands.length === 0 ? (
        <EmptyState
          title="No brands found"
          description={appliedSearch || statusFilter ? 'Try clearing or adjusting your search and status filter.' : 'Nothing to show yet.'}
          action={appliedSearch || statusFilter ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <div className="relative overflow-x-auto rounded-2xl bg-surface shadow-card">
          {isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-brand-500" />}
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="border-b border-navy-100 text-xs uppercase tracking-wide text-navy-400">
              <tr>
                {['Brand', 'Slug', 'Order', 'Status', 'Actions'].map((column) => (
                  <th key={column} className="px-4 py-3 font-semibold">{column}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-100">
              {brands.map((x) => (
                <tr key={x._id}>
                  <td className="px-4 py-3 font-medium">{x.name}</td>
                  <td className="px-4 py-3 text-navy-500">{x.slug}</td>
                  <td className="px-4 py-3">{x.order}</td>
                  <td className="px-4 py-3">{x.isActive ? 'Active' : 'Inactive'}</td>
                  <td className="flex gap-2 px-4 py-3">
                    <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(x)}><FiEdit2 /></Button>
                    <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => handleRemove(x)}><FiTrash2 /></Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={editing !== null} onClose={() => setEditing(null)} title={`${editing?._id ? 'Edit' : 'Add'} Brand`}>
        <form onSubmit={submit} className="space-y-4">
          <Input name="name" label="Name" defaultValue={editing?.name} required />
          <Input name="description" label="Description" defaultValue={editing?.description} />
          <Input name="logo" label="Image URL" defaultValue={editing?.logo} />
          <Input name="order" type="number" label="Display order" defaultValue={editing?.order || 0} />
          <label className="flex gap-2 text-sm"><input name="isActive" type="checkbox" defaultChecked={editing?.isActive !== false} /> Active</label>
          <label className="flex gap-2 text-sm"><input name="isFeatured" type="checkbox" defaultChecked={editing?.isFeatured} /> Featured</label>
          <Button type="submit" fullWidth>Save Brand</Button>
        </form>
      </Modal>
    </Page>
  );
}

export function ProductsPage() { const { data, isLoading } = useGetAdminProductsQuery({ page: 1, limit: 50 }); const { data: categories = [] } = useGetCategoriesQuery(); const { data: brands = [] } = useGetBrandsQuery(); const [create] = useCreateProductMutation(); const [update] = useUpdateProductMutation(); const [remove] = useDeleteProductMutation(); const [editing, setEditing] = useState(null); const toast = useToast(); const rows = data?.items || []; const submit = async (event) => { event.preventDefault(); const f = new FormData(event.currentTarget); const body = Object.fromEntries(f); ['price', 'mrp', 'stock', 'lowStockThreshold'].forEach((key) => { body[key] = Number(body[key] || 0); }); body.images = body.images.split('\n').map((image) => image.trim()).filter(Boolean); body.isActive = f.get('isActive') === 'on'; try { if (editing?._id) await update({ id: editing._id, ...body }).unwrap(); else await create(body).unwrap(); toast.success('Product saved'); setEditing(null); } catch (err) { toast.error(extractErrorMessage(err, 'Unable to save product')); } }; const handleRemove = async (p) => { if (!window.confirm(`Delete ${p.name}?`)) return; try { await remove(p._id).unwrap(); toast.success('Product deleted'); } catch (err) { toast.error(extractErrorMessage(err, 'Unable to delete product')); } }; return <Page name="Products" action={<Button leftIcon={<FiPlus />} onClick={() => setEditing({})}>Add product</Button>}>{isLoading ? <Loading /> : <><Table columns={['Product', 'SKU', 'Price', 'Stock', 'Published', 'Actions']} rows={rows} render={(p) => <tr key={p._id}><td className="px-4 py-3 font-medium">{p.name}</td><td className="px-4 py-3 text-navy-500">{p.sku}</td><td className="px-4 py-3">{formatPrice(p.price)}</td><td className="px-4 py-3">{p.stock}</td><td className="px-4 py-3">{p.isActive ? 'Yes' : 'No'}</td><td className="flex gap-2 px-4 py-3"><Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(p)}><FiEdit2 /></Button><Button size="sm" variant="danger" onClick={() => handleRemove(p)}>Delete</Button></td></tr>} empty="No products found." /><Modal open={editing !== null} onClose={() => setEditing(null)} title={`${editing?._id ? 'Edit' : 'Add'} product`} size="xl"><form onSubmit={submit} className="grid gap-4 md:grid-cols-2"><Input name="name" label="Name" defaultValue={editing?.name} required /><Input name="sku" label="SKU" defaultValue={editing?.sku} required /><Select name="category" label="Category" defaultValue={editing?.category?._id || editing?.category} options={categories.map((x) => ({ value: x._id, label: x.name }))} required /><Select name="brand" label="Brand" defaultValue={editing?.brand?._id || editing?.brand} options={brands.map((x) => ({ value: x._id, label: x.name }))} required /><Input name="price" type="number" label="Selling price" defaultValue={editing?.price} required /><Input name="mrp" type="number" label="MRP" defaultValue={editing?.mrp} required /><Input name="stock" type="number" label="Stock" defaultValue={editing?.stock || 0} /><Input name="lowStockThreshold" type="number" label="Low-stock threshold" defaultValue={editing?.lowStockThreshold || 5} /><div className="md:col-span-2"><Textarea name="description" label="Description" defaultValue={editing?.description} required /></div><div className="md:col-span-2"><Textarea name="images" label="Image URLs (one per line)" defaultValue={editing?.images?.join('\n')} required /></div><label className="flex gap-2 text-sm"><input name="isActive" type="checkbox" defaultChecked={editing?.isActive !== false} /> Published</label><div className="md:col-span-2"><Button type="submit">Save product</Button></div></form></Modal></>}</Page>; }

function SimpleResourcePage({ kind }) {
  const config = {
    Coupon: [useGetAdminCouponsQuery, useCreateAdminCouponMutation, useUpdateAdminCouponMutation, useDeleteAdminCouponMutation],
    Banner: [useGetAdminBannersQuery, useCreateAdminBannerMutation, useUpdateAdminBannerMutation, useDeleteAdminBannerMutation],
  }[kind];
  const { data: items = [], isLoading } = config[0]();
  const [create] = config[1]();
  const [update] = config[2]();
  const [remove] = config[3]();
  const [editing, setEditing] = useState(null);
  const toast = useToast();

  const submit = async (event) => {
    event.preventDefault();
    const f = new FormData(event.currentTarget);
    const body = Object.fromEntries(f);
    if (kind === 'Coupon') {
      body.code = (body.code || '').trim().toUpperCase();
      if (!body.code) {
        toast.error('Coupon code is required');
        return;
      }
      ['value', 'maxDiscount', 'minOrderValue', 'usageLimit', 'perUserLimit'].forEach((key) => {
        if (body[key]) body[key] = Number(body[key]);
        else delete body[key];
      });
      body.isActive = f.get('isActive') === 'on';
    } else {
      body.order = Number(body.order || 0);
      body.isActive = f.get('isActive') === 'on';
    }
    try {
      if (editing?._id) await update({ id: editing._id, ...body }).unwrap();
      else await create(body).unwrap();
      toast.success(`${kind} saved`);
      setEditing(null);
    } catch (e) {
      toast.error(extractErrorMessage(e, `Unable to save ${kind}`));
    }
  };

  const handleRemove = async (item) => {
    const label = kind === 'Coupon' ? item.code : item.title;
    if (!window.confirm(`Delete ${kind.toLowerCase()} "${label}"? This cannot be undone.`)) return;
    try {
      await remove(item._id).unwrap();
      toast.success(`${kind} deleted`);
    } catch (err) {
      toast.error(extractErrorMessage(err, `Unable to delete ${kind}`));
    }
  };

  const fields = kind === 'Coupon' ? (
    <>
      <Input name="code" label="Code" defaultValue={editing?.code} required />
      <Textarea name="description" label="Description" defaultValue={editing?.description} />
      <Select name="type" label="Discount type" defaultValue={editing?.type || 'percentage'} options={[{ value: 'percentage', label: 'Percentage' }, { value: 'fixed', label: 'Fixed amount' }]} />
      <Input name="value" type="number" label="Discount value" defaultValue={editing?.value} required />
      <Input name="expiresAt" type="date" label="Expires on" defaultValue={editing?.expiresAt?.slice(0, 10)} required />
    </>
  ) : (
    <>
      <Input name="title" label="Title" defaultValue={editing?.title} required />
      <Textarea name="subtitle" label="Subtitle" defaultValue={editing?.subtitle} />
      <Input name="image" label="Image URL" defaultValue={editing?.image} required />
      <Input name="ctaLabel" label="CTA label" defaultValue={editing?.ctaLabel} />
      <Input name="ctaLink" label="CTA link" defaultValue={editing?.ctaLink} />
      <Input name="order" type="number" label="Order" defaultValue={editing?.order || 0} />
    </>
  );

  return (
    <Page name={`${kind}s`} action={<Button leftIcon={<FiPlus />} onClick={() => setEditing({})}>Add {kind}</Button>}>
      {isLoading ? (
        <Loading />
      ) : (
        <>
          <Table
            columns={kind === 'Coupon' ? ['Code', 'Discount', 'Expires', 'Status', 'Actions'] : ['Title', 'Placement', 'Order', 'Status', 'Actions']}
            rows={items}
            render={(item) => (
              <tr key={item._id}>
                <td className="px-4 py-3 font-medium">{kind === 'Coupon' ? item.code : item.title}</td>
                <td className="px-4 py-3">{kind === 'Coupon' ? `${item.value}${item.type === 'percentage' ? '%' : ''}` : item.placement}</td>
                <td className="px-4 py-3">{kind === 'Coupon' ? formatDate(item.expiresAt) : item.order}</td>
                <td className="px-4 py-3">{item.isActive ? 'Active' : 'Hidden'}</td>
                <td className="flex gap-2 px-4 py-3">
                  <Button size="icon" variant="ghost" aria-label="Edit" onClick={() => setEditing(item)}><FiEdit2 /></Button>
                  <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => handleRemove(item)}><FiTrash2 /></Button>
                </td>
              </tr>
            )}
          />
          <Modal open={editing !== null} onClose={() => setEditing(null)} title={`${editing?._id ? 'Edit' : 'Add'} ${kind}`}>
            <form onSubmit={submit} className="space-y-4">
              {fields}
              <label className="flex gap-2 text-sm"><input name="isActive" type="checkbox" defaultChecked={editing?.isActive !== false} /> Active</label>
              <Button type="submit" fullWidth>Save {kind}</Button>
            </form>
          </Modal>
        </>
      )}
    </Page>
  );
}
export const CouponsPage = () => <SimpleResourcePage kind="Coupon" />;

const toDateTimeLocal = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return localDate.toISOString().slice(0, 16);
};

const getBannerStatus = (banner) => {
  if (!banner.isActive) return 'Hidden';
  const now = Date.now();
  if (banner.startsAt && new Date(banner.startsAt).getTime() > now) return 'Scheduled';
  if (banner.expiresAt && new Date(banner.expiresAt).getTime() < now) return 'Expired';
  return 'Active';
};

export function BannersPage() {
  const { data: banners = [], isLoading } = useGetAdminBannersQuery();
  const [createBanner, { isLoading: creating }] = useCreateAdminBannerMutation();
  const [updateBanner, { isLoading: updating }] = useUpdateAdminBannerMutation();
  const [deleteBanner] = useDeleteAdminBannerMutation();
  const [editing, setEditing] = useState(null);
  const toast = useToast();

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form);
    const isEditing = Boolean(editing?._id);

    body.image = body.image.trim();
    body.order = Number.parseInt(body.order || '0', 10);
    body.isActive = form.get('isActive') === 'on';

    ['title', 'mobileImage', 'ctaLink'].forEach((key) => {
      body[key] = body[key]?.trim() || '';
      if (!isEditing && !body[key]) delete body[key];
    });
    ['startsAt', 'expiresAt'].forEach((key) => {
      if (body[key]) {
        body[key] = new Date(body[key]).toISOString();
        return;
      }
      if (isEditing) body[key] = null;
      else delete body[key];
    });

    if (
      body.startsAt &&
      body.expiresAt &&
      new Date(body.expiresAt).getTime() <= new Date(body.startsAt).getTime()
    ) {
      toast.error('The expiry time must be later than the start time');
      return;
    }

    try {
      if (isEditing) await updateBanner({ id: editing._id, ...body }).unwrap();
      else await createBanner(body).unwrap();
      toast.success(`Banner ${isEditing ? 'updated' : 'added'}`);
      setEditing(null);
    } catch (error) {
      toast.error(extractErrorMessage(error, 'Unable to save banner'));
    }
  };

  const remove = async (banner) => {
    if (!window.confirm(`Delete banner "${banner.title || 'Untitled banner'}"? This cannot be undone.`)) return;
    try {
      await deleteBanner(banner._id).unwrap();
      toast.success('Banner deleted');
    } catch (error) {
      toast.error(extractErrorMessage(error, 'Unable to delete banner'));
    }
  };

  return (
    <Page
      name="Banners"
      action={(
        <Button leftIcon={<FiPlus />} onClick={() => setEditing({})}>
          Add another banner
        </Button>
      )}
    >
      <div className="mb-4 rounded-2xl border border-navy-100 bg-surface px-4 py-3 text-sm text-navy-600">
        <span className="font-semibold text-navy-900">{banners.length} banner{banners.length === 1 ? '' : 's'}</span>
        {' '}configured. Homepage banners are image-only; add an image destination to make the full banner clickable, or clear it to remove the click action.
      </div>

      {isLoading ? (
        <Loading />
      ) : (
        <Table
          columns={['Preview', 'Admin label / image link', 'Placement', 'Schedule', 'Order', 'Status', 'Actions']}
          rows={banners}
          empty="No banners yet. Add your first banner to begin."
          render={(banner) => (
            <tr key={banner._id}>
              <td className="px-4 py-3">
                <img
                  src={banner.image}
                  alt=""
                  className="h-14 w-24 rounded-lg border border-navy-100 bg-surface-subtle object-cover"
                />
              </td>
              <td className="max-w-xs px-4 py-3">
                <span className="block font-medium text-navy-900">{banner.title || 'Untitled banner'}</span>
                <span className="mt-1 block truncate text-xs text-navy-500">
                  {banner.ctaLink ? `Image link: ${banner.ctaLink}` : 'Image is not clickable'}
                </span>
              </td>
              <td className="px-4 py-3 capitalize">
                {banner.placement || 'hero'}
                <span className="block text-xs text-navy-400">{banner.theme || 'dark'} theme</span>
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-xs text-navy-600">
                <span className="block">From: {banner.startsAt ? formatDate(banner.startsAt) : 'Immediately'}</span>
                <span className="mt-1 block">Until: {banner.expiresAt ? formatDate(banner.expiresAt) : 'No expiry'}</span>
              </td>
              <td className="px-4 py-3 font-medium">{banner.order ?? 0}</td>
              <td className="px-4 py-3">{getBannerStatus(banner)}</td>
              <td className="flex gap-2 px-4 py-3">
                <Button size="icon" variant="ghost" aria-label={`Edit ${banner.title}`} onClick={() => setEditing(banner)}>
                  <FiEdit2 />
                </Button>
                <Button size="icon" variant="ghost" aria-label={`Delete ${banner.title}`} onClick={() => remove(banner)}>
                  <FiTrash2 />
                </Button>
              </td>
            </tr>
          )}
        />
      )}

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={`${editing?._id ? 'Edit' : 'Add'} banner`}
        description="Homepage banners display only the image. Set an optional destination to make the full image clickable."
        size="xl"
      >
        <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
          <Input
            name="title"
            label="Admin label / image description (optional)"
            defaultValue={editing?.title}
            placeholder="e.g. Eyeglasses 25% off"
            helper="Shown only in the admin dashboard and used as the image description for screen readers. It is never displayed on the homepage."
          />
          <div className="md:col-span-2">
            <Input
              name="image"
              label="Desktop banner image URL"
              defaultValue={editing?.image}
              placeholder="https://example.com/banner-desktop.jpg"
              helper="Used on PC and desktops (uniform size across all PC banners). Recommended ratio: 1920×700 to 1920×800."
              required
            />
          </div>
          <div className="md:col-span-2">
            <Input
              name="mobileImage"
              label="Mobile banner image URL (optional)"
              defaultValue={editing?.mobileImage}
              placeholder="https://example.com/banner-mobile.jpg"
              helper="Used on mobile screens (uniform size across all mobile banners). Recommended ratio: 800×800 to 1080×1080 (square/portrait). If empty, desktop image is used."
            />
          </div>
          <Input
            name="ctaLink"
            label="Full-image destination link (optional)"
            defaultValue={editing?.ctaLink}
            placeholder="e.g. /products?category=eyeglasses"
            helper="The whole banner image links here. Clear this field and save to remove the click action."
          />
          <Select
            name="placement"
            label="Placement"
            defaultValue={editing?.placement || 'hero'}
            options={[
              { value: 'hero', label: 'Homepage hero (Main carousel)' },
              { value: 'secondary', label: 'Secondary banner' },
              { value: 'strip', label: 'Promotional strip' },
              { value: 'category', label: 'Category banner' },
            ]}
            helper="Choose 'Homepage hero' to display this banner in the main storefront hero slider."
          />
          <Input
            name="order"
            type="number"
            step="1"
            label="Display order"
            defaultValue={editing?.order ?? 0}
            helper="Lower numbers appear first when multiple banners share a placement."
          />
          <div className="hidden md:block" />
          <Input
            name="startsAt"
            type="datetime-local"
            label="Start showing (optional)"
            defaultValue={toDateTimeLocal(editing?.startsAt)}
            helper="Leave empty to make it available immediately."
          />
          <Input
            name="expiresAt"
            type="datetime-local"
            label="Stop showing (optional)"
            defaultValue={toDateTimeLocal(editing?.expiresAt)}
            helper="Leave empty to keep showing it without an expiry date."
          />
          <label className="flex items-center gap-2 rounded-xl border border-navy-100 px-4 py-3 text-sm font-medium text-navy-700 md:col-span-2">
            <input
              name="isActive"
              type="checkbox"
              defaultChecked={editing?.isActive !== false}
              className="h-4 w-4 accent-brand-600"
            />
            Active and eligible to appear during its scheduled window
          </label>
          <div className="md:col-span-2">
            <Button type="submit" fullWidth loading={creating || updating}>
              {editing?._id ? 'Save banner changes' : 'Add banner'}
            </Button>
          </div>
        </form>
      </Modal>
    </Page>
  );
}

export function ReviewsPage() {
  const { data, isLoading } = useGetAdminReviewsQuery({ page: 1, limit: 30 });
  const [moderate] = useModerateReviewMutation();
  const rows = data?.items || [];
  const toast = useToast();
  const handleModerate = async (id, status) => {
    try {
      await moderate({ id, status }).unwrap();
      toast.success(`Review ${status}`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update review status'));
    }
  };
  return <Page name="Reviews">{isLoading ? <Loading /> : <Table columns={['Customer', 'Product', 'Rating', 'Review', 'Status']} rows={rows} render={(r) => <tr key={r._id}><td className="px-4 py-3">{r.user?.name || 'Customer'}</td><td className="px-4 py-3">{r.product?.name || 'Product'}</td><td className="px-4 py-3">{r.rating}/5</td><td className="max-w-xs px-4 py-3 text-navy-600">{r.comment}</td><td className="px-4 py-3"><StatusSelect value={r.status} options={['pending', 'approved', 'rejected']} onChange={(status) => handleModerate(r._id, status)} /></td></tr>} />}</Page>;
}
const RETURN_STATUS_FILTER_OPTIONS = [
  { value: '', label: 'All Statuses' },
  { value: 'requested', label: 'Requested' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'picked_up', label: 'Picked Up' },
  { value: 'refunded', label: 'Refunded' },
  { value: 'completed', label: 'Completed' },
];

const RETURN_ROW_STATUSES = ['requested', 'approved', 'rejected', 'picked_up', 'refunded', 'completed'];

export function ReturnsPage() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300).trim();
  const [queryState, setQueryState] = useState({ page: 1, search: '', status: '' });

  useEffect(() => {
    setQueryState((prev) =>
      prev.search === debouncedSearch ? prev : { ...prev, page: 1, search: debouncedSearch }
    );
  }, [debouncedSearch]);

  const { data, isLoading, isFetching, isError, error, refetch } = useGetAdminReturnsQuery({
    page: queryState.page,
    limit: 30,
    ...(queryState.status ? { status: queryState.status } : {}),
    ...(queryState.search ? { search: queryState.search } : {}),
  });
  const [update] = useUpdateAdminReturnMutation();
  const rows = data?.items || [];
  const meta = data?.meta;
  const toast = useToast();
  const hasFilters = Boolean(search || queryState.search || queryState.status);

  const clearFilters = () => {
    setSearch('');
    setQueryState({ page: 1, search: '', status: '' });
  };

  const handleStatusChange = async (id, status) => {
    try {
      await update({ id, status }).unwrap();
      toast.success(`Return status updated to ${status.replace('_', ' ')}`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update return status'));
    }
  };
  return (
    <Page name="Returns">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="w-full max-w-md">
          <Input
            value={search}
            onChange={(event) => {
              const nextValue = event.target.value;
              setSearch(nextValue);
              if (!nextValue.trim() && queryState.search) {
                setQueryState((prev) => ({ ...prev, page: 1, search: '' }));
              }
            }}
            leftIcon={<FiSearch />}
            placeholder="Search return ID, order ID, customer or product"
            aria-label="Search returns"
          />
        </div>
        <Select
          aria-label="Filter returns by status"
          containerClassName="w-full sm:w-48"
          value={queryState.status}
          options={RETURN_STATUS_FILTER_OPTIONS}
          onChange={(event) => setQueryState((prev) => ({ ...prev, page: 1, status: event.target.value }))}
        />
        {hasFilters && (
          <Button type="button" variant="ghost" onClick={clearFilters}>
            Clear
          </Button>
        )}
      </div>
      {isLoading ? <Loading /> : isError ? (
        <EmptyState
          title="Return requests could not be loaded"
          description={extractErrorMessage(error, 'Check the backend connection and try again.')}
          action={<Button onClick={refetch}>Try again</Button>}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No return requests found"
          description={queryState.search || queryState.status ? 'Try clearing or adjusting your search and status filter.' : 'Nothing to show yet.'}
          action={queryState.search || queryState.status ? <Button variant="secondary" onClick={clearFilters}>Clear filters</Button> : undefined}
        />
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-2xl bg-surface shadow-card">
            {isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-brand-500" />}
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b border-navy-100 text-xs uppercase tracking-wide text-navy-400">
                <tr>
                  {['Return ID', 'Order', 'Customer', 'Items & Reason', 'Requested', 'Status'].map((column) => (
                    <th key={column} className="px-4 py-3 font-semibold">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {rows.map((r) => (
                  <tr key={r._id}>
                    <td className="px-4 py-3 font-medium text-navy-900">
                      <span>{r.returnNumber || '—'}</span>
                      {r.type && <span className="mt-0.5 block text-xs capitalize text-navy-400">{r.type}</span>}
                    </td>
                    <td className="px-4 py-3 font-medium">{r.order?.orderNumber || '—'}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium text-navy-900">{r.user?.name || 'Customer'}</span>
                      {r.user?.email && <span className="mt-0.5 block text-xs text-navy-400">{r.user.email}</span>}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <p className="font-medium text-navy-800">
                        {r.items?.map((item) => item.name).filter(Boolean).join(', ') || '—'}
                      </p>
                      <p className="mt-0.5 text-xs text-navy-500">
                        {r.items?.[0]?.reason || r.comment || '—'}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">{formatDate(r.createdAt)}</td>
                    <td className="px-4 py-3">
                      <StatusSelect
                        value={r.status}
                        options={RETURN_ROW_STATUSES}
                        onChange={(status) => handleStatusChange(r._id, status)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && <Pagination className="mt-6" page={meta.page} totalPages={meta.totalPages} onChange={(nextPage) => setQueryState((prev) => ({ ...prev, page: nextPage }))} />}
        </>
      )}
    </Page>
  );
}

export function UsersPage() {
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300).trim();
  const [queryState, setQueryState] = useState({ page: 1, search: '' });

  useEffect(() => {
    setQueryState((prev) =>
      prev.search === debouncedSearch ? prev : { page: 1, search: debouncedSearch }
    );
  }, [debouncedSearch]);

  const { data, isLoading, isFetching, isError, error, refetch } = useGetAdminUsersQuery({
    page: queryState.page,
    limit: 50,
    ...(queryState.search ? { search: queryState.search } : {}),
  });
  const [setActive] = useSetUserActiveMutation();
  const [setRole] = useSetUserRoleMutation();
  const rows = data?.items || [];
  const meta = data?.meta;
  const toast = useToast();

  const clearSearch = () => {
    setSearch('');
    setQueryState({ page: 1, search: '' });
  };

  const handleRoleChange = async (id, role) => {
    try {
      await setRole({ id, role }).unwrap();
      toast.success(`User role updated to ${role}`);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update user role'));
    }
  };
  const handleToggleActive = async (id, currentActive) => {
    try {
      await setActive({ id, isActive: !currentActive }).unwrap();
      toast.success(currentActive ? 'User account disabled' : 'User account enabled');
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update user status'));
    }
  };
  return (
    <Page name="Users">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-full max-w-md">
          <Input
            value={search}
            onChange={(event) => {
              const nextValue = event.target.value;
              setSearch(nextValue);
              if (!nextValue.trim() && queryState.search) {
                setQueryState({ page: 1, search: '' });
              }
            }}
            leftIcon={<FiSearch />}
            placeholder="Search by name, email or phone"
            aria-label="Search users"
          />
        </div>
        {(search || queryState.search) && (
          <Button type="button" variant="ghost" onClick={clearSearch}>
            Clear
          </Button>
        )}
      </div>
      {isLoading ? <Loading /> : isError ? (
        <EmptyState
          title="Users could not be loaded"
          description={extractErrorMessage(error, 'Check the backend connection and try again.')}
          action={<Button onClick={refetch}>Try again</Button>}
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No users found"
          description={queryState.search ? `No users match “${queryState.search}”.` : 'Nothing to show yet.'}
          action={queryState.search ? <Button variant="secondary" onClick={clearSearch}>Clear search</Button> : undefined}
        />
      ) : (
        <>
          <div className="relative overflow-x-auto rounded-2xl bg-surface shadow-card">
            {isFetching && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-brand-500" />}
            <table className="w-full min-w-[650px] text-left text-sm">
              <thead className="border-b border-navy-100 text-xs uppercase tracking-wide text-navy-400">
                <tr>
                  {['User', 'Joined', 'Role', 'Access'].map((column) => (
                    <th key={column} className="px-4 py-3 font-semibold">{column}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-100">
                {rows.map((u) => (
                  <tr key={u._id}>
                    <td className="px-4 py-3">
                      <span className="font-medium">{u.name}</span>
                      <span className="block text-xs text-navy-400">{u.email}</span>
                      {u.phone && <span className="block text-xs text-navy-400">{u.phone}</span>}
                    </td>
                    <td className="px-4 py-3">{formatDate(u.createdAt)}</td>
                    <td className="px-4 py-3"><StatusSelect value={u.role} options={['user', 'admin']} onChange={(role) => handleRoleChange(u._id, role)} /></td>
                    <td className="px-4 py-3"><button type="button" onClick={() => handleToggleActive(u._id, u.isActive)} className="text-sm font-semibold text-brand-600">{u.isActive ? 'Active' : 'Disabled'}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && <Pagination className="mt-6" page={meta.page} totalPages={meta.totalPages} onChange={(nextPage) => setQueryState((prev) => ({ ...prev, page: nextPage }))} />}
        </>
      )}
    </Page>
  );
}

export function InventoryPage() { const { data: items = [], isLoading } = useGetLowStockQuery(); return <Page name="Inventory">{isLoading ? <Loading /> : <><div className="mb-4 flex items-center gap-2 rounded-xl bg-warning-light p-3 text-sm text-warning-dark"><FiAlertTriangle /> Products at or below their low-stock threshold need attention.</div><Table columns={['Product', 'SKU', 'Brand', 'Stock', 'Threshold', 'Status']} rows={items} render={(p) => <tr key={p._id}><td className="px-4 py-3 font-medium">{p.name}</td><td className="px-4 py-3">{p.sku}</td><td className="px-4 py-3">{p.brand}</td><td className="px-4 py-3 font-semibold">{p.stock}</td><td className="px-4 py-3">{p.lowStockThreshold}</td><td className="px-4 py-3 capitalize">{p.status.replaceAll('_', ' ')}</td></tr>} empty="Inventory levels look healthy." /></>}</Page>; }
export function ReportsPage() { const { data, isLoading } = useGetSalesReportQuery({}); const summary = data?.summary; return <Page name="Sales Reports">{isLoading ? <Loading /> : <><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[['Revenue', formatPrice(summary?.revenue || 0)], ['Orders', summary?.orders || 0], ['Items sold', summary?.items || 0], ['Discounts', formatPrice(summary?.discount || 0)]].map(([label, value]) => <Card key={label}><CardBody><p className="text-sm text-navy-500">{label}</p><p className="mt-2 text-h4 text-navy-900">{value}</p></CardBody></Card>)}</div><div className="mt-6"><Chart title="90-day revenue"><BarChart data={data?.byDay || []}><CartesianGrid stroke="#D9E1E8" /><XAxis dataKey="date" tick={{ fontSize: 11 }} /><YAxis /><Tooltip formatter={(v) => formatPrice(v)} /><Bar dataKey="revenue" fill="#087F7B" /></BarChart></Chart></div></>}</Page>; }

const DEFAULT_TRUST_BENEFITS = [
  {
    title: '100% Original Brands',
    subtitle: 'Guaranteed authenticity',
  },
  {
    title: '14-Day Return Policy',
    subtitle: 'Hassle-free returns',
  },
  {
    title: '1-Year Warranty On Frames',
    subtitle: 'Quality you can trust',
  },
  {
    title: 'Free Shipping',
    subtitle: 'Above ₹999',
  },
];

const DEFAULT_ANNOUNCEMENT_ITEMS = [
  { text: 'Free shipping on orders above ₹999', icon: 'truck' },
  { text: 'Easy 14-day returns', icon: 'refresh' },
  { text: '1-year warranty on frames', icon: 'shield' },
];

const ANNOUNCEMENT_ICON_OPTIONS = [
  { value: 'truck', label: 'Delivery truck' },
  { value: 'refresh', label: 'Return arrows' },
  { value: 'shield', label: 'Warranty shield' },
  { value: 'star', label: 'Premium star' },
  { value: 'zap', label: 'Lightning' },
  { value: 'gift', label: 'Gift' },
];

const toAnnouncementDraft = (item) => ({
  key: `${item.text}-${item.icon}-${Math.random().toString(36).slice(2)}`,
  text: item.text || '',
  icon: item.icon || 'shield',
});

const toTrustBenefitDraft = (item) => ({
  key: `${item.title}-${item.subtitle}-${Math.random().toString(36).slice(2)}`,
  title: item.title || '',
  subtitle: item.subtitle || '',
});

export function SettingsPage() {
  const { data, isLoading } = useGetSettingsQuery();
  const [update, { isLoading: saving }] = useUpdateSettingsMutation();
  const toast = useToast();
  const [announcementItems, setAnnouncementItems] = useState(() =>
    DEFAULT_ANNOUNCEMENT_ITEMS.map(toAnnouncementDraft)
  );
  const [trustBenefitItems, setTrustBenefitItems] = useState(() =>
    DEFAULT_TRUST_BENEFITS.map(toTrustBenefitDraft)
  );

  useEffect(() => {
    if (!Array.isArray(data?.announcementItems) || !data.announcementItems.length) return;
    setAnnouncementItems(data.announcementItems.map(toAnnouncementDraft));
  }, [data?.announcementItems]);

  useEffect(() => {
    if (!Array.isArray(data?.trustBenefits) || !data.trustBenefits.length) return;
    setTrustBenefitItems(data.trustBenefits.map(toTrustBenefitDraft));
  }, [data?.trustBenefits]);

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(form);
    ['freeShippingThreshold', 'standardShippingFee', 'expressShippingFee', 'taxPercent'].forEach((key) => {
      body[key] = Number(body[key] || 0);
    });
    body.socialLinks = {
      instagram: (body.instagram || '').trim(),
      facebook: (body.facebook || '').trim(),
      twitter: (body.twitter || '').trim(),
      youtube: (body.youtube || '').trim(),
    };
    body.homeCategoryImages = {
      eyeglasses: {
        men: (body.eyeglassesMenImage || '').trim(),
        women: (body.eyeglassesWomenImage || '').trim(),
        kids: (body.eyeglassesKidsImage || '').trim(),
      },
      sunglasses: {
        men: (body.sunglassesMenImage || '').trim(),
        women: (body.sunglassesWomenImage || '').trim(),
        kids: (body.sunglassesKidsImage || '').trim(),
      },
      styles: {
        wayfarer: (body.stylesWayfarerImage || '').trim(),
        round: (body.stylesRoundImage || '').trim(),
        rectangle: (body.stylesRectangleImage || '').trim(),
        catEye: (body.stylesCatEyeImage || '').trim(),
      },
    };
    body.trustBenefits = trustBenefitItems.map(({ title: benefitTitle, subtitle }) => ({
      title: benefitTitle.trim(),
      subtitle: subtitle.trim(),
    }));
    body.announcementItems = announcementItems.map(({ text, icon }) => ({ text: text.trim(), icon }));
    [
      'instagram',
      'facebook',
      'twitter',
      'youtube',
      'eyeglassesMenImage',
      'eyeglassesWomenImage',
      'eyeglassesKidsImage',
      'sunglassesMenImage',
      'sunglassesWomenImage',
      'sunglassesKidsImage',
      'stylesWayfarerImage',
      'stylesRoundImage',
      'stylesRectangleImage',
      'stylesCatEyeImage',
    ].forEach((key) => delete body[key]);

    try {
      await update(body).unwrap();
      toast.success('Store settings saved');
    } catch (error) {
      toast.error(extractErrorMessage(error, 'Unable to save settings'));
    }
  };

  if (isLoading) return <Loading />;

  return (
    <Page name="Store Settings">
      <Card>
        <CardBody>
          <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
            <Input name="storeName" label="Store name" defaultValue={data?.storeName} required />
            <Input name="supportEmail" label="Support email" type="email" defaultValue={data?.supportEmail} required />
            <Input name="supportPhone" label="Support phone" defaultValue={data?.supportPhone} required />
            <Input name="currency" label="Currency" defaultValue={data?.currency} required />
            <Input name="freeShippingThreshold" label="Free shipping threshold" type="number" defaultValue={data?.freeShippingThreshold} />
            <Input name="standardShippingFee" label="Standard shipping fee" type="number" defaultValue={data?.standardShippingFee} />
            <Input name="expressShippingFee" label="Express shipping fee" type="number" defaultValue={data?.expressShippingFee} />
            <Input name="taxPercent" label="Tax percent" type="number" defaultValue={data?.taxPercent} />
            <div className="md:col-span-2 mt-3 border-t border-navy-100 pt-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-navy-900">Top announcement bar</h2>
                  <p className="mt-1 text-sm text-navy-500">Edit the messages above the navigation. Add up to 12 items; visitors can scroll sideways when needed.</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiPlus />}
                  disabled={announcementItems.length >= 12}
                  onClick={() => setAnnouncementItems((items) => [
                    ...items,
                    toAnnouncementDraft({ text: '', icon: 'shield' }),
                  ])}
                >
                  Add announcement
                </Button>
              </div>
            </div>
            {announcementItems.map((item, index) => (
              <div key={item.key} className="grid gap-4 rounded-2xl border border-navy-100 bg-surface-subtle p-4 md:col-span-2 md:grid-cols-[1fr_14rem_auto]">
                <Input
                  label={`Message ${index + 1}`}
                  value={item.text}
                  required
                  maxLength={140}
                  onChange={(event) => setAnnouncementItems((items) => items.map((entry, itemIndex) => (
                    itemIndex === index ? { ...entry, text: event.target.value } : entry
                  )))}
                />
                <Select
                  label="Icon"
                  value={item.icon}
                  options={ANNOUNCEMENT_ICON_OPTIONS}
                  onChange={(event) => setAnnouncementItems((items) => items.map((entry, itemIndex) => (
                    itemIndex === index ? { ...entry, icon: event.target.value } : entry
                  )))}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="self-end text-error hover:bg-error-light"
                  aria-label={`Remove message ${index + 1}`}
                  disabled={announcementItems.length === 1}
                  onClick={() => setAnnouncementItems((items) => items.filter((_, itemIndex) => itemIndex !== index))}
                >
                  <FiTrash2 />
                </Button>
              </div>
            ))}
            <Input name="instagram" label="Instagram URL" defaultValue={data?.socialLinks?.instagram} />
            <Input name="facebook" label="Facebook URL" defaultValue={data?.socialLinks?.facebook} />
            <Input name="twitter" label="Twitter URL" defaultValue={data?.socialLinks?.twitter} />
            <Input name="youtube" label="YouTube URL" defaultValue={data?.socialLinks?.youtube} />

            <div className="md:col-span-2 mt-3 border-t border-navy-100 pt-5">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-navy-900">Homepage trust-benefit strip</h2>
                  <p className="mt-1 text-sm text-navy-500">Edit, add, or remove benefits shown on the homepage. Visitors can scroll sideways when needed.</p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  leftIcon={<FiPlus />}
                  disabled={trustBenefitItems.length >= 12}
                  onClick={() => setTrustBenefitItems((items) => [
                    ...items,
                    toTrustBenefitDraft({ title: '', subtitle: '' }),
                  ])}
                >
                  Add benefit
                </Button>
              </div>
            </div>
            {trustBenefitItems.map((item, index) => (
              <div
                key={item.key}
                className="grid gap-4 rounded-2xl border border-navy-100 bg-surface-subtle p-4 md:col-span-2 md:grid-cols-[1fr_1fr_auto]"
              >
                <div className="md:col-span-3">
                  <p className="font-semibold text-navy-900">Benefit {index + 1}</p>
                </div>
                <Input
                  label="Heading"
                  value={item.title}
                  required
                  maxLength={80}
                  onChange={(event) => setTrustBenefitItems((items) => items.map((entry, itemIndex) => (
                    itemIndex === index ? { ...entry, title: event.target.value } : entry
                  )))}
                />
                <Input
                  label="Supporting text"
                  value={item.subtitle}
                  required
                  maxLength={160}
                  onChange={(event) => setTrustBenefitItems((items) => items.map((entry, itemIndex) => (
                    itemIndex === index ? { ...entry, subtitle: event.target.value } : entry
                  )))}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="self-end text-error hover:bg-error-light"
                  aria-label={`Remove benefit ${index + 1}`}
                  disabled={trustBenefitItems.length === 1}
                  onClick={() => setTrustBenefitItems((items) => items.filter((_, itemIndex) => itemIndex !== index))}
                >
                  <FiTrash2 />
                </Button>
              </div>
            ))}

            <div className="md:col-span-2 mt-3 border-t border-navy-100 pt-5">
              <h2 className="text-lg font-semibold text-navy-900">Footer direct contact</h2>
              <p className="mt-1 text-sm text-navy-500">These details appear in the Direct Contact column at the bottom of every storefront page.</p>
            </div>
            <Input name="storeAddress" label="Store address" defaultValue={data?.storeAddress} placeholder="e.g. MG Road, Bengaluru, Karnataka 560001" />
            <Input name="whatsappNumber" label="WhatsApp number" defaultValue={data?.whatsappNumber} placeholder="e.g. +91 90000 00000" helper="Include the country code. This is used by the WhatsApp chat button." />
            <Input name="businessHoursTitle" label="Business-hours title" defaultValue={data?.businessHoursTitle} placeholder="e.g. Open every day" />
            <Textarea name="businessHoursText" label="Business-hours message" defaultValue={data?.businessHoursText} placeholder="e.g. Customer support is available from 9:00 AM to 8:00 PM." />

            <div className="md:col-span-2 mt-3 border-t border-navy-100 pt-5">
              <h2 className="text-lg font-semibold text-navy-900">Home category card images</h2>
              <p className="mt-1 text-sm text-navy-500">Paste a direct image URL for each card. Leave a field empty to use the current default image.</p>
            </div>
            <div className="md:col-span-2"><p className="text-sm font-semibold text-navy-800">Eyeglasses</p></div>
            <Input name="eyeglassesMenImage" label="Men image URL" type="url" defaultValue={data?.homeCategoryImages?.eyeglasses?.men} placeholder="https://example.com/eyeglasses-men.jpg" />
            <Input name="eyeglassesWomenImage" label="Women image URL" type="url" defaultValue={data?.homeCategoryImages?.eyeglasses?.women} placeholder="https://example.com/eyeglasses-women.jpg" />
            <Input name="eyeglassesKidsImage" label="Kids image URL" type="url" defaultValue={data?.homeCategoryImages?.eyeglasses?.kids} placeholder="https://example.com/eyeglasses-kids.jpg" />
            <div />
            <div className="md:col-span-2"><p className="text-sm font-semibold text-navy-800">Sunglasses</p></div>
            <Input name="sunglassesMenImage" label="Men image URL" type="url" defaultValue={data?.homeCategoryImages?.sunglasses?.men} placeholder="https://example.com/sunglasses-men.jpg" />
            <Input name="sunglassesWomenImage" label="Women image URL" type="url" defaultValue={data?.homeCategoryImages?.sunglasses?.women} placeholder="https://example.com/sunglasses-women.jpg" />
            <Input name="sunglassesKidsImage" label="Kids image URL" type="url" defaultValue={data?.homeCategoryImages?.sunglasses?.kids} placeholder="https://example.com/sunglasses-kids.jpg" />
            <div />
            <div className="md:col-span-2"><p className="text-sm font-semibold text-navy-800">Shop by style (Frame shapes)</p></div>
            <Input name="stylesWayfarerImage" label="Wayfarer image URL" type="url" defaultValue={data?.homeCategoryImages?.styles?.wayfarer} placeholder="https://example.com/wayfarer.jpg" />
            <Input name="stylesRoundImage" label="Round image URL" type="url" defaultValue={data?.homeCategoryImages?.styles?.round} placeholder="https://example.com/round.jpg" />
            <Input name="stylesRectangleImage" label="Rectangle image URL" type="url" defaultValue={data?.homeCategoryImages?.styles?.rectangle} placeholder="https://example.com/rectangle.jpg" />
            <Input name="stylesCatEyeImage" label="Cat-eye image URL" type="url" defaultValue={data?.homeCategoryImages?.styles?.catEye} placeholder="https://example.com/cat-eye.jpg" />

            <div className="md:col-span-2"><Button type="submit" loading={saving} leftIcon={<FiCheck />}>Save settings</Button></div>
          </form>
        </CardBody>
      </Card>
    </Page>
  );
}
