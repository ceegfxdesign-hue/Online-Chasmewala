import { FiSearch, FiX } from 'react-icons/fi';
import { Button, Card, CardBody, Input } from '@/components/ui';

/**
 * Consistent responsive search and filter toolbar placed above admin tables.
 */
export function AdminFilterBar({
  searchValue,
  onSearchChange,
  onSearchSubmit,
  searchPlaceholder = 'Search…',
  searchAriaLabel = 'Search',
  hasActiveFilters = false,
  onClearFilters,
  children,
}) {
  const handleSubmit = (event) => {
    event.preventDefault();
    onSearchSubmit?.(event);
  };

  return (
    <Card elevation="flat" className="mb-5">
      <CardBody className="p-4 sm:p-4">
        <div className="flex flex-wrap items-end gap-3">
          <form onSubmit={handleSubmit} className="min-w-[240px] flex-1">
            <Input
              aria-label={searchAriaLabel}
              value={searchValue}
              onChange={(event) => onSearchChange(event.target.value)}
              leftIcon={<FiSearch />}
              placeholder={searchPlaceholder}
            />
          </form>
          {children}
          {hasActiveFilters && onClearFilters && (
            <Button
              type="button"
              variant="ghost"
              leftIcon={<FiX />}
              onClick={onClearFilters}
            >
              Clear filters
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}

export default AdminFilterBar;
