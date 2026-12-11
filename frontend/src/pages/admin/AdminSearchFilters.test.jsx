import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HelmetProvider } from 'react-helmet-async';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import AdminOrdersPage from './AdminOrdersPage';
import AdminProductsPage from './AdminProductsPage';
import AdminContactLensesPage from './AdminContactLensesPage';
import AdminLensPackagesPage from './AdminLensPackagesPage';
import { BrandsPage, ReturnsPage, UsersPage } from './AdminPages';
import { DEFAULT_FRAME_LENSES } from '@/lib/frameLenses';

const mocks = vi.hoisted(() => ({
  ordersCalls: [],
  productsCalls: [],
  brandsCalls: [],
  usersCalls: [],
  returnsCalls: [],
  updateReturn: vi.fn(),
  settingsData: null,
  ordersResponse: { items: [], meta: { page: 1, total: 0, totalPages: 1 } },
  productsResponse: { items: [], meta: { page: 1, total: 0, totalPages: 1 } },
  productsError: null,
  productsRefetch: vi.fn(),
  brandsData: [],
  usersResponse: { items: [], meta: { page: 1, total: 0, totalPages: 1 } },
  returnsResponse: { items: [], meta: { page: 1, total: 0, totalPages: 1 } },
}));

vi.mock('@/features/admin/adminApi', () => ({
  useGetAdminOrdersQuery: (params) => {
    mocks.ordersCalls.push(params);
    return { data: mocks.ordersResponse, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() };
  },
  useUpdateAdminOrderMutation: () => [vi.fn(), { isLoading: false }],
  useGetAdminReturnsQuery: (params) => {
    mocks.returnsCalls.push(params);
    return { data: mocks.returnsResponse, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() };
  },
  useUpdateAdminReturnMutation: () => [mocks.updateReturn],
  useGetAdminUsersQuery: (params) => {
    mocks.usersCalls.push(params);
    return { data: mocks.usersResponse, isLoading: false, isFetching: false, isError: false, refetch: vi.fn() };
  },
  useSetUserActiveMutation: () => [vi.fn()],
  useSetUserRoleMutation: () => [vi.fn()],
  useCreateBrandMutation: () => [vi.fn()],
  useUpdateBrandMutation: () => [vi.fn()],
  useDeleteBrandMutation: () => [vi.fn()],
  useGetSettingsQuery: () => ({ data: mocks.settingsData, isLoading: false, isError: false }),
  useUpdateSettingsMutation: () => [vi.fn(), { isLoading: false }],
  useGetDashboardQuery: () => ({ data: {}, isLoading: false }),
  useGetRevenueQuery: () => ({ data: [] }),
  useGetCategorySplitQuery: () => ({ data: [] }),
  useGetOrderStatusQuery: () => ({ data: [] }),
  useGetAdminReviewsQuery: () => ({ data: { items: [] }, isLoading: false }),
  useModerateReviewMutation: () => [vi.fn()],
  useGetAdminCouponsQuery: () => ({ data: [], isLoading: false }),
  useCreateAdminCouponMutation: () => [vi.fn()],
  useUpdateAdminCouponMutation: () => [vi.fn()],
  useDeleteAdminCouponMutation: () => [vi.fn()],
  useGetAdminBannersQuery: () => ({ data: [], isLoading: false }),
  useCreateAdminBannerMutation: () => [vi.fn(), { isLoading: false }],
  useUpdateAdminBannerMutation: () => [vi.fn(), { isLoading: false }],
  useDeleteAdminBannerMutation: () => [vi.fn()],
  useGetLowStockQuery: () => ({ data: [], isLoading: false }),
  useGetSalesReportQuery: () => ({ data: {}, isLoading: false }),
  useCreateCategoryMutation: () => [vi.fn()],
  useUpdateCategoryMutation: () => [vi.fn()],
  useDeleteCategoryMutation: () => [vi.fn()],
}));

vi.mock('@/features/products/productApi', () => ({
  useGetAdminProductsQuery: (params) => {
    mocks.productsCalls.push(params);
    return {
      data: mocks.productsError ? undefined : mocks.productsResponse,
      isLoading: false,
      isFetching: false,
      isError: Boolean(mocks.productsError),
      error: mocks.productsError,
      refetch: mocks.productsRefetch,
    };
  },
  useGetCategoriesQuery: () => ({
    data: [
      { _id: 'cat-eye', name: 'Eyeglasses', slug: 'eyeglasses' },
      { _id: 'cat-cl', name: 'Contact Lenses', slug: 'contact-lenses' },
    ],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetBrandsQuery: (params) => {
    mocks.brandsCalls.push(params);
    return {
      data: mocks.brandsData,
      isLoading: false,
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useCreateProductMutation: () => [vi.fn()],
  useUpdateProductMutation: () => [vi.fn()],
  useDeleteProductMutation: () => [vi.fn()],
}));

vi.mock('@/features/settings/settingsApi', () => ({
  useGetFrameLensConfigurationQuery: () => ({
    data: DEFAULT_FRAME_LENSES,
    isError: false,
    isLoading: false,
  }),
}));

vi.mock('@/features/products/lensPackageSync', () => ({
  updatePackageProductTypes: vi.fn(),
}));

vi.mock('@/contexts/ToastContext', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

function renderWithHelmet(ui) {
  return render(<HelmetProvider>{ui}</HelmetProvider>);
}

describe('Admin panel search and Returns status filter', () => {
  beforeEach(() => {
    mocks.ordersCalls.length = 0;
    mocks.productsCalls.length = 0;
    mocks.brandsCalls.length = 0;
    mocks.usersCalls.length = 0;
    mocks.returnsCalls.length = 0;
    mocks.productsError = null;
    mocks.productsRefetch.mockReset();
    mocks.updateReturn.mockReset();
    mocks.settingsData = { frameLensConfiguration: structuredClone(DEFAULT_FRAME_LENSES) };
    mocks.brandsData = [
      { _id: 'brand-ray', name: 'Ray-Ban', slug: 'ray-ban', order: 1, isActive: true },
      { _id: 'brand-oak', name: 'Oakley', slug: 'oakley', order: 2, isActive: true },
    ];
  });

  it('retains Orders search bar, order status filter, clear filters, and pagination', async () => {
    const user = userEvent.setup();
    mocks.ordersResponse = {
      items: [
        {
          _id: 'ord-1',
          orderNumber: 'OC-1001',
          createdAt: '2026-10-10T10:00:00.000Z',
          status: 'confirmed',
          payment: { method: 'upi', status: 'paid' },
          pricing: { total: 2499 },
          shippingAddress: { fullName: 'Aarav', phone: '9876543210', city: 'BLR', state: 'KA' },
          user: { name: 'Aarav', email: 'aarav@example.com' },
          items: [{ _id: 'i1', name: 'Frame', quantity: 1 }],
        },
      ],
      meta: { page: 1, total: 25, totalPages: 2 },
    };

    renderWithHelmet(<AdminOrdersPage />);
    await user.type(screen.getByLabelText(/Search by order ID/i), 'aarav');
    await user.click(screen.getByRole('button', { name: 'Search' }));
    await user.selectOptions(screen.getByLabelText('Filter orders by status'), 'confirmed');

    expect(mocks.ordersCalls.at(-1)).toMatchObject({
      page: 1,
      search: 'aarav',
      status: 'confirmed',
    });

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(mocks.ordersCalls.at(-1).page).toBe(2);

    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    expect(mocks.ordersCalls.at(-1)).toEqual({ page: 1, limit: 20 });
  });

  it('keeps Products search bar visible, loads all products by default, and distinguishes errors vs empty search', async () => {
    const user = userEvent.setup();
    mocks.productsResponse = {
      items: [
        {
          _id: 'p-1',
          name: 'Aura Rectangle',
          sku: 'OC1000',
          price: 1799,
          stock: 10,
          isActive: true,
          variants: [],
        },
      ],
      meta: { page: 1, total: 1, totalPages: 1 },
    };

    const view = renderWithHelmet(<AdminProductsPage />);
    expect(screen.getByText('Aura Rectangle')).toBeInTheDocument();
    expect(screen.getByLabelText('Search products')).toBeInTheDocument();

    // Type a search query that yields empty results: search bar remains visible!
    mocks.productsResponse = { items: [], meta: { page: 1, total: 0, totalPages: 1 } };
    await user.type(screen.getByLabelText('Search products'), 'Nonexistent');
    await waitFor(() =>
      expect(mocks.productsCalls.at(-1)).toMatchObject({ page: 1, limit: 50, search: 'Nonexistent' })
    );
    expect(screen.getByLabelText('Search products')).toBeInTheDocument();
    expect(screen.getByText('No matching products')).toBeInTheDocument();

    // Clearing search restores default list
    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    await waitFor(() => expect(mocks.productsCalls.at(-1)).toEqual({ page: 1, limit: 50 }));

    // API error shows error UI with retry, not "No products found"
    mocks.productsError = { message: 'Request timed out' };
    view.rerender(<HelmetProvider><AdminProductsPage /></HelmetProvider>);
    expect(screen.getByText('Products could not be loaded')).toBeInTheDocument();
    expect(screen.queryByText('No products found')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.productsRefetch).toHaveBeenCalledOnce();
  });

  it('retains Contact Lenses kind pills and search bar even when no matches are found', async () => {
    const user = userEvent.setup();
    mocks.productsResponse = {
      items: [
        {
          _id: 'cl-1',
          name: 'Aqua Clear',
          sku: 'CL-01',
          price: 999,
          stock: 10,
          isActive: true,
          category: { _id: 'cat-cl', slug: 'contact-lenses', name: 'Contact Lenses' },
          brand: { name: 'Ray-Ban' },
          contactLens: { kind: 'clear', lensesPerBox: 30 },
        },
      ],
      meta: { page: 1, total: 1, totalPages: 1 },
    };

    renderWithHelmet(<AdminContactLensesPage />);
    expect(screen.getByText('Aqua Clear')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search contact lens products'), 'Nonexistent');
    expect(screen.getByText('No matching contact-lens products')).toBeInTheDocument();
    expect(screen.getByLabelText('Search contact lens products')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'All contact products' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    expect(screen.getByText('Aqua Clear')).toBeInTheDocument();
  });

  it('adds search bar to Lens Packages across name, ribbon, and category while keeping search visible on empty results', async () => {
    const user = userEvent.setup();
    renderWithHelmet(<AdminLensPackagesPage />);
    const table = screen.getByRole('table');
    expect(within(table).getByText('Anti-Glare Premium')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search lens packages'), 'Free Lenses');
    expect(within(table).getByText('Anti-Glare Premium')).toBeInTheDocument();
    expect(within(table).queryByText('BLU Thin')).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText('Search lens packages'));
    await user.type(screen.getByLabelText('Search lens packages'), 'Work Friendly');
    expect(within(table).getByText('BLU Screen Protection')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Search lens packages'));
    await user.type(screen.getByLabelText('Search lens packages'), 'NoSuchPackage');
    expect(screen.getByText('No matching lens packages')).toBeInTheDocument();
    expect(screen.getByLabelText('Search lens packages')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(within(screen.getByRole('table')).getByText('Anti-Glare Premium')).toBeInTheDocument();
  });

  it('loads Brands via GET /brands?includeInactive=true and supports search, status filter, and clear', async () => {
    const user = userEvent.setup();
    renderWithHelmet(<BrandsPage />);
    expect(mocks.brandsCalls.at(-1)).toEqual({ includeInactive: true });
    expect(screen.getByText('Ray-Ban')).toBeInTheDocument();
    expect(screen.getByText('Oakley')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search brands'), 'Ray');
    await waitFor(() =>
      expect(mocks.brandsCalls.at(-1)).toEqual({ includeInactive: true, search: 'Ray' })
    );

    await user.selectOptions(screen.getByLabelText('Filter brands by status'), 'false');
    await waitFor(() =>
      expect(mocks.brandsCalls.at(-1)).toEqual({
        includeInactive: true,
        search: 'Ray',
        isActive: 'false',
      })
    );

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(mocks.brandsCalls.at(-1)).toEqual({ includeInactive: true }));
  });

  it('searches Users across name, email, and phone via backend query and restores list on clear', async () => {
    const user = userEvent.setup();
    mocks.usersResponse = {
      items: [
        {
          _id: 'u-1',
          name: 'Priya Sharma',
          email: 'priya@example.com',
          phone: '9123456789',
          role: 'user',
          isActive: true,
          createdAt: '2026-10-01T10:00:00.000Z',
        },
      ],
      meta: { page: 1, total: 1, totalPages: 1 },
    };

    renderWithHelmet(<UsersPage />);
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search users'), '912345');
    await waitFor(() => expect(mocks.usersCalls.at(-1)).toMatchObject({ page: 1, limit: 50, search: '912345' }));

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(mocks.usersCalls.at(-1)).toEqual({ page: 1, limit: 50 }));
  });

  it('supports search and all 7 Returns status dropdown options without modifying return status', async () => {
    const user = userEvent.setup();
    mocks.returnsResponse = {
      items: [
        {
          _id: 'ret-1',
          returnNumber: 'RET-ABC-1234',
          type: 'return',
          status: 'requested',
          createdAt: '2026-11-05T10:00:00.000Z',
          order: { orderNumber: 'OC-RET-1' },
          user: { name: 'Demo Customer', email: 'demo@example.com' },
          items: [{ name: 'Aviator Classic', reason: 'Wrong size' }],
        },
      ],
      meta: { page: 1, total: 35, totalPages: 2 },
    };

    renderWithHelmet(<ReturnsPage />);
    const statusFilter = screen.getByLabelText('Filter returns by status');
    const options = within(statusFilter)
      .getAllByRole('option')
      .map((opt) => ({ value: opt.value, label: opt.textContent }));

    expect(options).toEqual([
      { value: '', label: 'All Statuses' },
      { value: 'requested', label: 'Requested' },
      { value: 'approved', label: 'Approved' },
      { value: 'rejected', label: 'Rejected' },
      { value: 'picked_up', label: 'Picked Up' },
      { value: 'refunded', label: 'Refunded' },
      { value: 'completed', label: 'Completed' },
    ]);
    expect(statusFilter).toHaveValue('');

    for (const opt of options.slice(1)) {
      await user.selectOptions(statusFilter, opt.value);
      expect(mocks.returnsCalls.at(-1).status).toBe(opt.value);
    }
    expect(mocks.updateReturn).not.toHaveBeenCalled();

    await user.selectOptions(statusFilter, '');
    expect(mocks.returnsCalls.at(-1).status).toBeUndefined();

    await user.type(screen.getByLabelText('Search returns'), 'RET-ABC');
    await user.selectOptions(statusFilter, 'picked_up');
    await waitFor(() =>
      expect(mocks.returnsCalls.at(-1)).toMatchObject({
        page: 1,
        limit: 30,
        search: 'RET-ABC',
        status: 'picked_up',
      })
    );

    await user.click(screen.getByRole('button', { name: '2' }));
    expect(mocks.returnsCalls.at(-1).page).toBe(2);

    await user.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(mocks.returnsCalls.at(-1)).toEqual({ page: 1, limit: 30 }));
  });
});
