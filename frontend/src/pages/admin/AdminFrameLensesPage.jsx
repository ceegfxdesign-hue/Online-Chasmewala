import PowerRanges from './PowerRanges';
/** Admin editor for the shared frame-lens storefront configuration. */
import { useEffect, useState } from 'react';
import { Button, Card, CardBody, Checkbox, Input, Select } from '@/components/ui';
import { useToast } from '@/contexts/ToastContext';
import { useGetSettingsQuery, useUpdateSettingsMutation } from '@/features/admin/adminApi';
import { normalizeFrameLenses } from '@/lib/frameLenses';
import { ROUTES } from '@/constants/routes';

const groups = ['powerTypes', 'packageCategories', 'packages', 'prescriptionFields'];
const clone = (value) => {
  const config = normalizeFrameLenses(value);
  groups.forEach((group) => {
    config[group] = config[group].map((item) => ({ ...item, draftKey: crypto.randomUUID() }));
  });
  return config;
};
const templates = {
  powerTypes: {
    id: '',
    label: '',
    subtitle: '',
    badge: '',
    badgeColor: 'brand',
    icon: 'Eye',
    iconBgColor: 'brand',
    price: 0,
    requiresPrescription: true,
    autoAdvance: true,
    isActive: true,
  },
  packageCategories: { id: '', label: '', isActive: true },
  prescriptionFields: {
    key: '',
    label: '',
    min: '',
    max: '',
    step: '',
    scope: 'per-eye',
    required: false,
    isActive: true,
    powerTypes: [],
    fieldType: 'dropdown',
    placeholder: '',
    helpText: '',
  },
};
const titles = {
  powerTypes: 'Eye Power Types',
  prescriptionFields: 'Prescription Fields',
  packageCategories: 'Lens package categories',
  packages: 'Lens packages',
};

export default function AdminFrameLensesPage({ eyePower = false }) {
  const sections = eyePower
    ? ['powerTypes', 'prescriptionFields']
    : ['packageCategories', 'packages'];
  const { data, isLoading, isError, refetch } = useGetSettingsQuery(undefined, {
    refetchOnMountOrArgChange: eyePower,
  });
  const [updateSettings, { isLoading: isSaving }] = useUpdateSettingsMutation();
  const [configuration, setConfiguration] = useState(() => clone());
  const [revision, setRevision] = useState();
  const [dirty, setDirty] = useState(false);
  const toast = useToast();
  useEffect(() => {
    if (!eyePower || dirty || !refetch) return;
    // Packages may have been added in a separate admin tab.
    const refresh = () => refetch();
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [eyePower, dirty, refetch]);
  useEffect(() => {
    if (data && !dirty) {
      setRevision(data.updatedAt);
      setConfiguration(clone(data.frameLensConfiguration));
    }
  }, [data, dirty]);
  const change = (fn) => {
    setDirty(true);
    setConfiguration(fn);
  };
  const update = (group, index, field, value) =>
    change((current) => {
      const next = {
        ...current,
        [group]: current[group].map((item, i) =>
          i === index
            ? {
                ...item,
                [field]: value,
                ...(field === 'key' && value === 'sph' ? { scope: 'per-eye', isActive: true } : {}),
              }
            : item
        ),
      };
      if (group === 'powerTypes' && field === 'id') {
        const old = current[group][index].id;
        next.prescriptionFields = current.prescriptionFields.map((f) => ({
          ...f,
          ranges: f.ranges?.map((r) => (r.powerType === old ? { ...r, powerType: value } : r)),
        }));
      }
      if (field === 'id' && (group === 'powerTypes' || group === 'packageCategories')) {
        const old = current[group][index].id,
          ref = group === 'powerTypes' ? 'powerTypes' : 'categories';
        for (const target of group === 'powerTypes'
          ? ['packages', 'prescriptionFields']
          : ['packages'])
          next[target] = next[target].map((item) => ({
            ...item,
            [ref]: (item[ref] || []).map((id) => (id === old ? value : id)),
          }));
      }
      return next;
    });
  const remove = (group, index) => {
    const item = configuration[group][index];
    if (
      group === 'powerTypes' &&
      [...configuration.packages, ...configuration.prescriptionFields].some(
        (x) => x.powerTypes?.includes(item.id) || x.ranges?.some((r) => r.powerType === item.id)
      )
    ) {
      toast.error('Reassign linked packages and fields before removing this type.');
      return;
    }
    if (!window.confirm('Remove ' + (item.label || 'this item') + '? Save to apply this change.'))
      return;
    change((current) => {
      const old = current[group][index].id;
      const next = { ...current, [group]: current[group].filter((_, i) => i !== index) };
      if (group === 'powerTypes' || group === 'packageCategories') {
        const ref = group === 'powerTypes' ? 'powerTypes' : 'categories';
        for (const target of group === 'powerTypes'
          ? ['packages', 'prescriptionFields']
          : ['packages'])
          next[target] = next[target].map((item) => ({
            ...item,
            [ref]: (item[ref] || []).filter((id) => id !== old),
          }));
      }
      return next;
    });
  };
  const add = (group) =>
    change((current) => ({
      ...current,
      [group]: [
        ...current[group],
        {
          ...templates[group],
          isNew: true,
          order: current[group].length,
          draftKey: crypto.randomUUID(),
        },
      ],
    }));
  const general = (field, value) =>
    change((current) => ({
      ...current,
      generalSettings: { ...current.generalSettings, [field]: value },
    }));
  const save = async (event) => {
    event.preventDefault();
    const clean = { ...configuration };
    if (eyePower) {
      const hasSph = (t) =>
        configuration.prescriptionFields.some(
          (f) =>
            f.key === 'sph' &&
            f.isActive &&
            f.scope === 'per-eye' &&
            f.fieldType !== 'text' &&
            (!f.powerTypes?.length || f.powerTypes.includes(t.id))
        );
      for (const field of configuration.prescriptionFields) {
        if (field.ranges?.some((r) => [r.min, r.max, r.price].includes('')))
          return toast.error('Complete all range values for ' + field.label);
      }
      const missing = configuration.powerTypes.find((t) => t.requiresPrescription && !hasSph(t));
      if (missing)
        return toast.error(
          'Assign active, numeric, per-eye SPH to ' + missing.label + ' before saving.'
        );
    }
    groups.forEach((group) => {
      clean[group] = configuration[group].map(({ draftKey: _key, isNew: _new, ...item }) => item);
    });
    if (eyePower) {
      // Preserve the sequence for storefronts that read fields in array order.
      clean.prescriptionFields.sort((a, b) => a.order - b.order);
      clean.prescriptionFields.forEach((f) => {
        f.required = f.key === 'sph';
      });
    }
    try {
      await updateSettings({
        frameLensConfiguration: clean,
        frameLensUpdatedAt: revision,
      }).unwrap();
      setDirty(false);
      toast.success(eyePower ? 'Eye power saved' : 'Frame lens configuration saved');
    } catch (error) {
      const fieldErrors = error?.data?.errors || error?.errors;
      let msg =
        error?.data?.message ||
        error?.message ||
        'Unable to save configuration. Check unique IDs and field limits.';
      if (Array.isArray(fieldErrors) && fieldErrors.length > 0) {
        msg = fieldErrors
          .map((err) => {
            const field = err.field
              ? err.field
                  .replace(/^frameLensConfiguration\./, '')
                  .split('.')
                  .slice(-1)[0]
              : '';
            return field ? `${field}: ${err.message}` : err.message;
          })
          .join('; ');
      }
      if (eyePower && /unrecognized key.*packageId/i.test(msg)) {
        return toast.error(
          'This server does not support package-specific prices. Update the backend and retry. Your changes are still in this form.'
        );
      }
      toast.error(msg);
    }
  };
  const field = (group, item, index, name, label, type = 'text', options) => {
    const props = {
      label,
      disabled:
        eyePower &&
        ((['id', 'key'].includes(name) && !item.isNew) || (item.key === 'sph' && name === 'scope')),
      value: item[name] ?? '',
      onChange: (e) =>
        update(
          group,
          index,
          name,
          type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value
        ),
    };
    return options ? (
      <Select key={name} {...props} options={options.map((value) => ({ value, label: value }))} />
    ) : (
      <Input
        key={name}
        {...props}
        type={type}
        step={type === 'number' ? 'any' : undefined}
        required={(eyePower && type === 'number') || ['id', 'key', 'label', 'name'].includes(name)}
      />
    );
  };
  const check = (group, item, index, name, label) => (
    <Checkbox
      key={name}
      label={label}
      disabled={item.key === 'sph' && name === 'isActive' && item.isActive}
      checked={item[name] ?? (name === 'isActive' || name === 'autoAdvance')}
      onChange={(e) => update(group, index, name, e.target.checked)}
    />
  );
  const choices = (group, item, index, name, options, label) => (
    <fieldset className="rounded-xl border border-navy-100 p-3">
      <legend className="text-sm font-semibold">{label}</legend>
      <p className="mb-2 text-xs text-navy-500">No selections means all.</p>
      <div className="flex flex-wrap gap-3">
        {options.map((option) => (
          <Checkbox
            key={option.draftKey}
            disabled={!option.id}
            label={option.label || option.id || 'Untitled'}
            checked={(item[name] || []).includes(option.id)}
            onChange={(e) =>
              update(
                group,
                index,
                name,
                e.target.checked
                  ? [...(item[name] || []), option.id]
                  : (item[name] || []).filter((id) => id !== option.id)
              )
            }
          />
        ))}
      </div>
    </fieldset>
  );
  if (isLoading) return <p>Loading lens configuration…</p>;
  if (isError || !data)
    return <p role="alert">Unable to load lens settings. Reload before editing.</p>;
  return (
    <div>
      <h1 className="text-h3 text-navy-900">{eyePower ? 'Eye Power' : 'Lens for frames'}</h1>
      <p className="mb-6 mt-2 text-sm text-navy-500">
        {eyePower
          ? 'SPH is required for each prescription type. Other fields are optional. Disable referenced types to retire them.'
          : 'Manage lens categories, packages and drawer settings.'}
      </p>
      <form
        onInvalid={(e) => {
          const parent = e.target.closest('details');
          if (parent) parent.open = true;
        }}
        onSubmit={save}
        className="space-y-6"
      >
        {!eyePower && (
          <a className="font-semibold text-brand-700" href={ROUTES.adminEyePower}>
            Manage Eye Power and prescription fields
          </a>
        )}
        {sections.map((group, g) =>
          group === 'packages' ? (
            <Card key={group}>
              <CardBody>
                <h2 className="text-lg font-semibold">{g + 1}. Lens packages</h2>
                <p className="my-3 text-sm text-navy-500">
                  Manage package cards, prices, warranty, features and coupons on the dedicated
                  page.
                </p>
                <a
                  className="font-semibold text-brand-600 underline"
                  href={ROUTES.adminLensPackages}
                >
                  Manage Lens Packages →
                </a>
              </CardBody>
            </Card>
          ) : (
            <Card key={group}>
              <CardBody className="space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-lg font-semibold">
                    {g + 1}. {titles[group]}
                  </h2>
                  <Button type="button" variant="outline" onClick={() => add(group)}>
                    Add{' '}
                    {group === 'powerTypes'
                      ? 'power type'
                      : group === 'packageCategories'
                        ? 'category'
                        : 'field'}
                  </Button>
                </div>
                {configuration[group].map((item, index) => (
                  <details
                    open={!eyePower || item.isNew}
                    key={item.draftKey}
                    className="group rounded-xl border border-navy-200 px-4 py-3 open:space-y-3"
                  >
                    <summary className="cursor-pointer text-sm font-semibold text-navy-900">
                      {item.label || 'New item'}
                      <span className="float-right text-xs font-medium text-brand-700">
                        {item.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </summary>
                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {field(
                        group,
                        item,
                        index,
                        group === 'prescriptionFields' ? 'key' : 'id',
                        group === 'prescriptionFields' ? 'Key' : 'ID'
                      )}
                      {field(group, item, index, 'label', 'Customer label')}
                      {field(group, item, index, 'order', 'Display order', 'number')}
                      {group === 'powerTypes' && (
                        <>
                          {field(group, item, index, 'subtitle', 'Subtitle')}
                          {field(group, item, index, 'badge', 'Badge text')}
                          {field(group, item, index, 'badgeColor', 'Badge color', 'text', [
                            'brand',
                            'navy',
                            'success',
                            'error',
                            'warning',
                            'accent',
                          ])}
                          {field(group, item, index, 'icon', 'Icon', 'text', [
                            'Eye',
                            'Monitor',
                            'Layers',
                            'Square',
                            'Sun',
                            'Shield',
                          ])}
                          {field(group, item, index, 'iconBgColor', 'Icon background', 'text', [
                            'brand',
                            'purple',
                            'blue',
                            'grey',
                            'navy',
                          ])}
                          {field(group, item, index, 'price', 'Additional price (₹)', 'number')}
                        </>
                      )}
                      {group === 'prescriptionFields' && (
                        <>
                          {field(group, item, index, 'fieldType', 'Field type', 'text', [
                            'dropdown',
                            'number',
                            'text',
                          ])}
                          {field(group, item, index, 'scope', 'Scope', 'text', [
                            'per-eye',
                            'shared',
                          ])}
                          {field(group, item, index, 'min', 'Minimum', 'number')}
                          {field(group, item, index, 'max', 'Maximum', 'number')}
                          {field(group, item, index, 'step', 'Increment', 'number')}
                          {field(group, item, index, 'placeholder', 'Placeholder')}
                          {field(group, item, index, 'helpText', 'Help text')}
                        </>
                      )}
                    </div>
                    {group === 'prescriptionFields' &&
                      choices(
                        group,
                        item,
                        index,
                        'powerTypes',
                        configuration.powerTypes,
                        'Compatible power types'
                      )}
                    <div className="flex flex-wrap gap-4">
                      {check(group, item, index, 'isActive', 'Active')}
                      {group === 'powerTypes' && (
                        <>
                          {check(
                            group,
                            item,
                            index,
                            'requiresPrescription',
                            'Requires prescription'
                          )}
                        </>
                      )}

                      {group === 'prescriptionFields' && (
                        <span className="text-sm text-navy-500">
                          {item.key === 'sph' ? 'Required' : 'Optional'}
                        </span>
                      )}
                      {!(item.key === 'sph' && !item.isNew) && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="ml-auto"
                          onClick={() => remove(group, index)}
                          aria-label={'Remove ' + (item.label || 'item')}
                        >
                          Remove
                        </Button>
                      )}
                    </div>
                  </details>
                ))}
              </CardBody>
            </Card>
          )
        )}
        {eyePower && <PowerRanges configuration={configuration} update={update} />}
        {!eyePower && (
          <Card>
            <CardBody className="space-y-4">
              <h2 className="text-lg font-semibold">3. General lens flow settings</h2>
              <details className="rounded-xl border border-navy-200 p-4">
                <summary className="cursor-pointer font-semibold">Drawer interface text</summary>
                <div className="mt-4 grid gap-3 md:grid-cols-2">
                  {Object.entries(configuration.generalSettings.uiText)
                    .filter(([name]) => !name.startsWith('later'))
                    .map(([name, value]) => (
                      <Input
                        key={name}
                        label={name.replace(/([A-Z])/g, ' $1')}
                        value={value}
                        required
                        maxLength={180}
                        onChange={(e) =>
                          general('uiText', {
                            ...configuration.generalSettings.uiText,
                            [name]: e.target.value,
                          })
                        }
                      />
                    ))}
                </div>
              </details>
              <div className="grid gap-3 md:grid-cols-2">
                {[
                  ['drawerTitle', 'Drawer title'],
                  ['learnMoreUrl', 'Learn more URL'],
                  ['ctaText', 'Final button text'],
                  ['noPrescriptionMessage', 'No-prescription message'],
                ].map(([name, label]) => (
                  <Input
                    key={name}
                    label={label}
                    value={configuration.generalSettings[name]}
                    required={name !== 'learnMoreUrl'}
                    onChange={(e) => general(name, e.target.value)}
                  />
                ))}
                {configuration.generalSettings.stepLabels.map((label, i) => (
                  <Input
                    key={i}
                    label={'Step ' + (i + 1) + ' label'}
                    required
                    value={label}
                    onChange={(e) =>
                      general(
                        'stepLabels',
                        configuration.generalSettings.stepLabels.map((x, j) =>
                          i === j ? e.target.value : x
                        )
                      )
                    }
                  />
                ))}
              </div>
              <Checkbox
                label="Show running total"
                checked={configuration.generalSettings.showRunningTotal}
                onChange={(e) => general('showRunningTotal', e.target.checked)}
              />
              <p className="text-sm text-navy-500">
                Power types and package selections advance automatically.
              </p>
            </CardBody>
          </Card>
        )}
        <Button type="submit" loading={isSaving}>
          {eyePower ? 'Save eye power' : 'Save lens configuration'}
        </Button>
      </form>
    </div>
  );
}
