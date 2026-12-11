import { useCallback, useEffect, useRef, useState } from 'react';
import { useDebounce } from '@/hooks/useDebounce';

/**
 * Shared paginated search and filter state for admin list pages.
 * Updates `page: 1` atomically when debounced search or filters change.
 */
export function useAdminQueryState(initialFilters = {}, delay = 300) {
  const initialRef = useRef(initialFilters);
  const [searchDraft, setSearchDraft] = useState('');
  const debouncedSearch = useDebounce(searchDraft, delay);
  const [state, setState] = useState({
    page: 1,
    search: '',
    filters: initialFilters,
  });

  useEffect(() => {
    const trimmed = debouncedSearch.trim();
    setState((prev) => (prev.search === trimmed ? prev : { ...prev, page: 1, search: trimmed }));
  }, [debouncedSearch]);

  const setPage = useCallback((nextPage) => {
    setState((prev) => (prev.page === nextPage ? prev : { ...prev, page: nextPage }));
  }, []);

  const setFilter = useCallback((key, value) => {
    setState((prev) => ({
      ...prev,
      page: 1,
      filters: { ...prev.filters, [key]: value },
    }));
  }, []);

  const applySearch = useCallback(
    (event) => {
      event?.preventDefault();
      const trimmed = searchDraft.trim();
      setState((prev) =>
        prev.search === trimmed && prev.page === 1 ? prev : { ...prev, page: 1, search: trimmed }
      );
    },
    [searchDraft]
  );

  const clearAll = useCallback(() => {
    setSearchDraft('');
    setState({ page: 1, search: '', filters: initialRef.current });
  }, []);

  const hasActiveFilters =
    Boolean(searchDraft.trim()) ||
    Boolean(state.search) ||
    Object.entries(state.filters).some(([key, val]) => val !== initialRef.current[key]);

  return {
    page: state.page,
    search: state.search,
    searchDraft,
    filters: state.filters,
    hasActiveFilters,
    setSearchDraft,
    setPage,
    setFilter,
    applySearch,
    clearAll,
  };
}

export default useAdminQueryState;
