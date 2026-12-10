/**
 * Product & catalog API endpoints injected into the RTK Query base API. Provides
 * cached hooks for listings, facets, details, search and home collections, plus
 * admin mutations.
 */
import { baseApi } from '@/services/baseApi';

let randomSortUnsupported = false;

export function resetRandomSortSupport() {
  randomSortUnsupported = false;
}

function isUnsupportedRandomSortError(error, params) {
  if (params?.sort !== 'random' || error?.status !== 422 || !Array.isArray(error?.errors)) {
    return false;
  }
  return error.errors.some((entry) => entry?.field === 'sort' || entry?.field === 'seed');
}

function stripRandomSort(params = {}) {
  const { sort: _sort, seed: _seed, ...rest } = params;
  return rest;
}

export const productApi = baseApi.injectEndpoints({
  endpoints: (builder) => ({
    getProducts: builder.query({
      // Fall back to the backend's default sort if a staggered deployment has
      // not yet rolled out the `sort=random` validator update.
      async queryFn(params, _queryApi, _extraOptions, fetchWithBQ) {
        const requestParams =
          randomSortUnsupported && params?.sort === 'random' ? stripRandomSort(params) : params;
        const result = await fetchWithBQ({ url: '/products', params: requestParams });
        if (result.error && isUnsupportedRandomSortError(result.error, requestParams)) {
          randomSortUnsupported = true;
          const fallback = await fetchWithBQ({
            url: '/products',
            params: stripRandomSort(requestParams),
          });
          if (fallback.error) return { error: fallback.error };
          return { data: { items: fallback.data.data, meta: fallback.data.meta } };
        }
        if (result.error) return { error: result.error };
        return { data: { items: result.data.data, meta: result.data.meta } };
      },
      keepUnusedDataFor: 300,
      providesTags: (result) =>
        result
          ? [...result.items.map((p) => ({ type: 'Product', id: p._id })), { type: 'Product', id: 'LIST' }]
          : [{ type: 'Product', id: 'LIST' }],
    }),

    getProductFacets: builder.query({
      query: (params) => ({ url: '/products/facets', params }),
      transformResponse: (res) => res.data,
      keepUnusedDataFor: 300,
    }),

    getCollections: builder.query({
      query: (seed) => ({ url: '/products/collections', params: seed ? { seed } : undefined }),
      transformResponse: (res) => res.data,
      providesTags: [{ type: 'Product', id: 'COLLECTIONS' }],
      // Home collection data is reused while customers navigate around the
      // storefront, so avoid refetching it on every return to the home page.
      keepUnusedDataFor: 300,
    }),

    getSuggestions: builder.query({
      query: (q) => ({ url: '/products/suggest', params: { q } }),
      transformResponse: (res) => res.data,
    }),

    getProductBySlug: builder.query({
      query: (slug) => ({ url: `/products/${slug}` }),
      transformResponse: (res) => res.data,
      providesTags: (result) => (result ? [{ type: 'Product', id: result._id }] : []),
    }),

    getRelatedProducts: builder.query({
      query: (slug) => ({ url: `/products/${slug}/related` }),
      transformResponse: (res) => res.data,
    }),

    getProductReviews: builder.query({
      query: ({ slug, ...params }) => ({ url: `/products/${slug}/reviews`, params }),
      transformResponse: (res) => ({ items: res.data, meta: res.meta }),
      providesTags: (r, e, arg) => [{ type: 'Review', id: arg.slug }],
    }),

    getReviewSummary: builder.query({
      query: (slug) => ({ url: `/products/${slug}/reviews/summary` }),
      transformResponse: (res) => res.data,
      providesTags: (r, e, slug) => [{ type: 'Review', id: `${slug}-summary` }],
    }),

    getCategories: builder.query({
      query: () => ({ url: '/categories' }),
      transformResponse: (res) => res.data,
      providesTags: [{ type: 'Category', id: 'LIST' }],
    }),

    getBrands: builder.query({
      query: (params) => ({ url: '/brands', params }),
      transformResponse: (res) => res.data,
      providesTags: [{ type: 'Brand', id: 'LIST' }],
      keepUnusedDataFor: 300,
    }),

    // ── Admin ──────────────────────────────────────────────────────────────
    getAdminProducts: builder.query({
      query: (params) => ({ url: '/products/admin', params }),
      transformResponse: (res) => ({ items: res.data, meta: res.meta }),
      providesTags: [{ type: 'Product', id: 'ADMIN_LIST' }],
    }),
    createProduct: builder.mutation({
      query: (body) => ({ url: '/products', method: 'post', data: body }),
      invalidatesTags: [
        { type: 'Product', id: 'LIST' },
        { type: 'Product', id: 'COLLECTIONS' },
        { type: 'Product', id: 'ADMIN_LIST' },
      ],
    }),
    updateProduct: builder.mutation({
      query: ({ id, ...body }) => ({ url: `/products/${id}`, method: 'patch', data: body }),
      invalidatesTags: (r, e, arg) => [
        { type: 'Product', id: arg.id },
        { type: 'Product', id: 'LIST' },
        { type: 'Product', id: 'COLLECTIONS' },
        { type: 'Product', id: 'ADMIN_LIST' },
      ],
    }),
    deleteProduct: builder.mutation({
      query: (id) => ({ url: `/products/${id}`, method: 'delete' }),
      invalidatesTags: [
        { type: 'Product', id: 'LIST' },
        { type: 'Product', id: 'COLLECTIONS' },
        { type: 'Product', id: 'ADMIN_LIST' },
      ],
    }),
  }),
  overrideExisting: false,
});

export const {
  useGetProductsQuery,
  useGetProductFacetsQuery,
  useGetCollectionsQuery,
  useLazyGetSuggestionsQuery,
  useGetProductBySlugQuery,
  useGetRelatedProductsQuery,
  useGetProductReviewsQuery,
  useGetReviewSummaryQuery,
  useGetCategoriesQuery,
  useGetBrandsQuery,
  useGetAdminProductsQuery,
  useCreateProductMutation,
  useUpdateProductMutation,
  useDeleteProductMutation,
} = productApi;
