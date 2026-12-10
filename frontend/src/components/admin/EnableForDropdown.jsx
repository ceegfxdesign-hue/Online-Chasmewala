import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { Button, Checkbox, Portal } from '@/components/ui';
import {
  LENS_PACKAGE_PRODUCT_TYPES,
  getPackageEnabledProductTypes,
} from '@/lib/frameLenses';
import { cn } from '@/utils/cn';

const PANEL_WIDTH = 244;

export function EnableForDropdown({
  pack,
  disabled = false,
  loading = false,
  onApply,
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(() => getPackageEnabledProductTypes(pack));
  const [coords, setCoords] = useState({ top: 0, left: 0 });
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  const persistedTypes = getPackageEnabledProductTypes(pack);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const estimatedHeight = 220;
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUpward = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const top = openUpward
      ? Math.max(8, rect.top - estimatedHeight - 6)
      : Math.min(window.innerHeight - estimatedHeight - 8, rect.bottom + 6);
    const left = Math.max(
      8,
      Math.min(window.innerWidth - PANEL_WIDTH - 8, rect.right - PANEL_WIDTH)
    );
    setCoords({ top, left });
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (loading) return;
      const inTrigger = triggerRef.current?.contains(event.target);
      const inPanel = panelRef.current?.contains(event.target);
      if (!inTrigger && !inPanel) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !loading) {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, loading]);

  const toggleOpen = () => {
    if (!open) {
      setSelected(getPackageEnabledProductTypes(pack));
    }
    setOpen((prev) => !prev);
  };

  const toggleType = (typeId, checked) => {
    setSelected((current) =>
      checked
        ? current.includes(typeId)
          ? current
          : [...current, typeId]
        : current.filter((item) => item !== typeId)
    );
  };

  const handleApply = async () => {
    try {
      await onApply(pack, selected);
      setOpen(false);
    } catch {
      // Keep dropdown open so the admin can retry or adjust selection after error toast.
    }
  };

  return (
    <div className="inline-block">
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="sm"
        loading={loading}
        disabled={disabled}
        onClick={toggleOpen}
        aria-haspopup="true"
        aria-expanded={open}
        aria-label={`Enable ${pack.name} for product types`}
        className={cn(
          'gap-1.5',
          open && 'bg-navy-100 text-navy-900'
        )}
      >
        <span>Enable for</span>
        {persistedTypes.length > 0 && (
          <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-brand-700">
            {persistedTypes.length}
          </span>
        )}
        <FiChevronDown
          className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')}
          aria-hidden="true"
        />
      </Button>

      {open && (
        <Portal>
          <div
            ref={panelRef}
            role="group"
            aria-label={`Enable ${pack.name} for`}
            style={{ top: coords.top, left: coords.left, width: PANEL_WIDTH }}
            className="fixed z-50 rounded-xl border border-navy-200 bg-surface p-3 shadow-elevated"
          >
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-navy-500">
              Enable for
            </p>
            <div className="space-y-2">
              {LENS_PACKAGE_PRODUCT_TYPES.map((type) => (
                <Checkbox
                  key={type.id}
                  label={type.label}
                  checked={selected.includes(type.id)}
                  disabled={loading}
                  onChange={(event) => toggleType(type.id, event.target.checked)}
                />
              ))}
            </div>
            <div className="mt-3 flex items-center justify-end gap-2 border-t border-navy-100 pt-2.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={loading}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                loading={loading}
                disabled={loading}
                onClick={handleApply}
              >
                Apply
              </Button>
            </div>
          </div>
        </Portal>
      )}
    </div>
  );
}

export default EnableForDropdown;
