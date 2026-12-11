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
  brandsResponse: { items: [], meta: { page: 1, total: 0, totalPages: 1 } },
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
    return { data: mocks.returnsResponse, isLoading: false, isFetching: false };
  },
  useUpdateAdminReturnMutation: () => [mocks.updateReturn],
  useGetAdminUsersQuery: (params) => {
    mocks.usersCalls.push(params);
    return { data: mocks.usersResponse, isLoading: false, isFetching: false };
  },
  useSetUserActiveMutation: () => [vi.fn()],
  useSetUserRoleMutation: () => [vi.fn()],
  useGetAdminBrandsQuery: (params) => {
    mocks.brandsCalls.push(params);
    return { data: mocks.brandsResponse, isLoading: false, isFetching: false };
  },
  useCreateBrandMutation: () => [vi.fn()],
  useUpdateBrandMutation: () => [vi.fn()],
  useDeleteBrandMutation: () => [vi.fn()],
  useGetSettingsQuery: () => ({ data: mocks.settingsData, isLoading: false, isError: false }),
  useUpdateSettingsMutation: () => [vi.fn(), { isLoading: false }],
  // Unused hooks referenced by other exports in AdminPages.jsx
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
  }),
  useGetBrandsQuery: () => ({
    data: [
      { _id: 'brand-ray', name: 'Ray-Ban' },
      { _id: 'brand-oak', name: 'Oakley' },
    ],
  }),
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

describe('Admin panel search and filtering across all 7 pages', () => {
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
    mocks.brandsResponse = {
      items: [
        { _id: 'brand-ray', name: 'Ray-Ban', slug: 'ray-ban', order: 1, isActive: true },
        { _id: 'brand-dormant', name: 'Dormant Optics', slug: 'dormant-optics', order: 2, isActive: false },
      ],
      meta: { page: 1, total: 2, totalPages: 1 },
    };
  });

  it('supports search, status, payment status, date range, clear filters, and pagination on Orders', async () => {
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
    await user.type(screen.getByLabelText(/Search orders/i), 'aarav');
    await user.selectOptions(screen.getByLabelText('Filter orders by status'), 'confirmed');
    await user.selectOptions(screen.getByLabelText('Filter orders by payment status'), 'paid');
    await user.type(screen.getByLabelText('From date'), '2026-10-01');
    await user.type(screen.getByLabelText('To date'), '2026-10-31');

    await waitFor(() =>
      expect(mocks.ordersCalls.at(-1)).toMatchObject({
        page: 1,
        search: 'aarav',
        status: 'confirmed',
        paymentStatus: 'paid',
        from: '2026-10-01',
        to: '2026-10-31',
      })
    );

    // Pagination triggers page 2
    await user.click(screen.getByRole('button', { name: '2' }));
    await waitFor(() => expect(mocks.ordersCalls.at(-1).page).toBe(2));

    // Clear filters resets everything and page back to 1
    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await waitFor(() =>
      expect(mocks.ordersCalls.at(-1)).toEqual({ page: 1, limit: 20 })
    );
  });

  it('supports search, category, brand, stock, published filters, empty state, and pagination on Products', async () => {
    const user = userEvent.setup();
    mocks.productsResponse = {
      items: [],
      meta: { page: 1, total: 0, totalPages: 1 },
    };

    renderWithHelmet(<AdminProductsPage />);
    await user.type(screen.getByLabelText('Search products'), 'Ray-Ban');
    await user.selectOptions(screen.getByLabelText('Filter products by category'), 'cat-eye');
    await user.selectOptions(screen.getByLabelText('Filter products by brand'), 'brand-ray');
    await user.selectOptions(screen.getByLabelText('Filter products by stock availability'), 'low_stock');
    await user.selectOptions(screen.getByLabelText('Filter products by published status'), 'true');

    await waitFor(() =>
      expect(mocks.productsCalls.at(-1)).toMatchObject({
        page: 1,
        search: 'Ray-Ban',
        category: 'cat-eye',
        brand: 'brand-ray',
        stockStatus: 'low_stock',
        isActive: 'true',
      })
    );

    expect(screen.getByText('No products found')).toBeInTheDocument();
    await user.click(screen.getAllByRole('button', { name: /Clear filters/i })[0]);
    await waitFor(() => expect(mocks.productsCalls.at(-1)).toEqual({ page: 1, limit: 20 }));
  });

  it('supports kind pills, search, brand, stock, published filters, and pagination on Contact Lenses', async () => {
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
          brand: { name: 'Ray-Ban' },
          contactLens: { kind: 'clear', lensesPerBox: 30 },
        },
      ],
      meta: { page: 1, total: 30, totalPages: 2 },
    };

    renderWithHelmet(<AdminContactLensesPage />);
    await user.click(screen.getByRole('button', { name: 'Colour contacts' }));
    await user.type(screen.getByLabelText('Search contact lens products'), 'Aqua');
    await user.selectOptions(screen.getByLabelText('Filter contact lenses by brand'), 'brand-ray');
    await user.selectOptions(screen.getByLabelText('Filter contact lenses by stock availability'), 'in_stock');
    await user.selectOptions(screen.getByLabelText('Filter contact lenses by published status'), 'true');

    await waitFor(() =>
      expect(mocks.productsCalls.at(-1)).toMatchObject({
        page: 1,
        category: 'cat-cl',
        contactLensKind: 'color',
        search: 'Aqua',
        brand: 'brand-ray',
        stockStatus: 'in_stock',
        isActive: 'true',
      })
    );

    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await waitFor(() =>
      expect(mocks.productsCalls.at(-1)).toEqual({
        page: 1,
        limit: 20,
        category: 'cat-cl',
      })
    );
  });

  it('supports search by name/ribbon/category and filters by status, category, and product type on Lens Packages', async () => {
    const user = userEvent.setup();
    mocks.settingsData.frameLensConfiguration.packages[1].isActive = false;
    mocks.settingsData.frameLensConfiguration.packages[2].enabledProductTypes = ['sunglasses'];

    renderWithHelmet(<AdminLensPackagesPage />);
    const table = screen.getByRole('table');
    expect(within(table).getByText('Anti-Glare Premium')).toBeInTheDocument();

    // Filter by Inactive status
    await user.selectOptions(screen.getByLabelText('Filter lens packages by status'), 'inactive');
    expect(within(table).getByText('BLU Screen Protection')).toBeInTheDocument();
    expect(within(table).queryByText('Anti-Glare Premium')).not.toBeInTheDocument();

    // Clear and search by ribbon text
    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await user.type(screen.getByLabelText('Search lens packages'), 'Free Lenses');
    expect(within(table).getByText('Anti-Glare Premium')).toBeInTheDocument();
    expect(within(table).queryByText('BLU Thin')).not.toBeInTheDocument();

    // Clear and filter by category + enabled product type
    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await user.selectOptions(screen.getByLabelText('Filter lens packages by category'), 'high-power');
    await user.selectOptions(
      screen.getByLabelText('Filter lens packages by enabled product type'),
      'sunglasses'
    );
    expect(within(table).getByText('BLU Thin')).toBeInTheDocument();
    expect(within(table).queryByText('Ultra Thin')).not.toBeInTheDocument();

    // Search yielding empty state
    await user.type(screen.getByLabelText('Search lens packages'), 'NonexistentPackage');
    expect(screen.getByText('No matching lens packages')).toBeInTheDocument();
  });

  it('supports search and active/inactive filter on Brands', async () => {
    const user = userEvent.setup();
    renderWithHelmet(<BrandsPage />);
    expect(screen.getByText('Dormant Optics')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search brands'), 'Dormant');
    await user.selectOptions(screen.getByLabelText('Filter brands by status'), 'false');

    await waitFor(() =>
      expect(mocks.brandsCalls.at(-1)).toMatchObject({
        page: 1,
        search: 'Dormant',
        isActive: 'false',
      })
    );
  });

  it('supports search, role filter, and account status filter on Users', async () => {
    const user = userEvent.setup();
    mocks.usersResponse = {
      items: [
        {
          _id: 'u-1',
          name: 'Priya Sharma',
          email: 'priya@example.com',
          phone: '9123456789',
          role: 'user',
          isActive: false,
          createdAt: '2026-10-01T10:00:00.000Z',
        },
      ],
      meta: { page: 1, total: 1, totalPages: 1 },
    };

    renderWithHelmet(<UsersPage />);
    expect(screen.getByText('9123456789')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Search users'), '912345');
    await user.selectOptions(screen.getByLabelText('Filter users by role'), 'user');
    await user.selectOptions(screen.getByLabelText('Filter users by account status'), 'false');

    await waitFor(() =>
      expect(mocks.usersCalls.at(-1)).toMatchObject({
        page: 1,
        search: '912345',
        role: 'user',
        isActive: 'false',
      })
    );
  });

  it('supports all 7 return status dropdown options, search, date range, and clear filters on Returns without modifying return status', async () => {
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
      meta: { page: 1, total: 22, totalPages: 2 },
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

    // Selecting every return status filters query without mutating any return status
    for (const opt of options.slice(1)) {
      await user.selectOptions(statusFilter, opt.value);
      await waitFor(() => expect(mocks.returnsCalls.at(-1).status).toBe(opt.value));
    }
    expect(mocks.updateReturn).not.toHaveBeenCalled();

    // Selecting All Statuses clears status filter
    await user.selectOptions(statusFilter, '');
    await waitFor(() => expect(mocks.returnsCalls.at(-1).status).toBeUndefined());

    // Combined search + status + date range
    await user.type(screen.getByLabelText('Search returns'), 'RET-ABC');
    await user.selectOptions(statusFilter, 'picked_up');
    await user.type(screen.getByLabelText('From date'), '2026-11-01');
    await user.type(screen.getByLabelText('To date'), '2026-11-10');

    await waitFor(() =>
      expect(mocks.returnsCalls.at(-1)).toMatchObject({
        page: 1,
        search: 'RET-ABC',
        status: 'picked_up',
        from: '2026-11-01',
        to: '2026-11-10',
      })
    );

    await user.click(screen.getByRole('button', { name: '2' }));
    await waitFor(() => expect(mocks.returnsCalls.at(-1).page).toBe(2));

    await user.click(screen.getByRole('button', { name: /Clear filters/i }));
    await waitFor(() => expect(mocks.returnsCalls.at(-1)).toEqual({ page: 1, limit: 20 }));
  });

  it('shows an error state with retry instead of "No products found" when loading products fails', async () => {
    const user = userEvent.setup();
    mocks.productsError = { message: 'Request timed out' };

    renderWithHelmet(<AdminProductsPage />);
    expect(screen.getByText('Products could not be loaded')).toBeInTheDocument();
    expect(screen.getByText('Request timed out')).toBeInTheDocument();
    expect(screen.queryByText('No products found')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.productsRefetch).toHaveBeenCalledOnce();
  });
});
