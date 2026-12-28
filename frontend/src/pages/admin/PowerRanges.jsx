import { useState } from 'react';
import { activeSorted, appliesTo, powerRangesFor } from '@/lib/frameLenses';
import { Button, Card, CardBody, Checkbox, Input, Select } from '@/components/ui';

export default function PowerRanges({ configuration, update }) {
  const [type, setType] = useState('');
  const [packageId, setPackageId] = useState('');
  const [fieldId, setFieldId] = useState('');
  const modes = configuration.powerTypes.filter((t) => t.requiresPrescription && t.id);
  const mode = modes.find((t) => t.draftKey === type) || modes[0];
  const packages = activeSorted(configuration.packages).filter(
    (p) => mode && appliesTo(p, mode.id)
  );
  const pack = packages.find((p) => p.id === packageId) || packages[0];
  const fields = configuration.prescriptionFields.filter(
    (f) =>
      f.key &&
      f.fieldType !== 'text' &&
      mode &&
      (!f.powerTypes?.length || f.powerTypes.includes(mode.id))
  );
  const field = fields.find((f) => f.draftKey === fieldId) || fields[0];
  const rows = powerRangesFor(field, mode?.id, pack?.id);
  // Copy shared ranges on first edit, preserving the defaults for other packages.
  const save = (next) =>
    update('prescriptionFields', configuration.prescriptionFields.indexOf(field), 'ranges', [
      ...(field.ranges || []).filter((r) => r.powerType !== mode.id || r.packageId !== pack.id),
      ...next.map((r) => ({ ...r, packageId: pack.id })),
    ]);
  const change = (index, patch) =>
    save(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const options = (list) =>
    list.map((item) => ({ value: item.draftKey, label: item.label || item.id || item.key }));
  return (
    <Card>
      <CardBody className="space-y-4">
        <h2 className="text-lg font-semibold">3. Power Range &amp; Pricing</h2>
        <p className="text-sm text-navy-500">
          Cover every increment without gaps or overlaps. Prices apply per eye for the selected
          package. Enter 0 for a free range.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Select
            label="Power type"
            options={options(modes)}
            value={mode?.draftKey || ''}
            onChange={(e) => {
              setType(e.target.value);
              setPackageId('');
            }}
          />
          <Select
            label="Lens Package"
            options={packages.map((p) => ({ value: p.id, label: p.name }))}
            value={pack?.id || ''}
            disabled={!pack}
            onChange={(e) => setPackageId(e.target.value)}
          />
          <Select
            label="Power field"
            options={options(fields)}
            value={field?.draftKey || ''}
            onChange={(e) => setFieldId(e.target.value)}
          />
        </div>
        {!field ? (
          <p>Assign a numeric field to a prescription type first.</p>
        ) : !pack ? (
          <p>No active lens packages are compatible with this power type.</p>
        ) : (
          <>
            {field.ranges?.some((r) => r.powerType === mode.id && !r.packageId) && (
              <p className="text-sm text-navy-500">
                {rows[0]?.packageId
                  ? 'Removing all custom ranges restores shared prices.'
                  : 'Using shared prices. Edits apply only to this package. Set a price of 0 for free coverage.'}
              </p>
            )}
            <p className="text-sm font-semibold text-brand-700">
              {field.label} · {field.min} to {field.max} · Step {field.step}
            </p>
            {rows.length === 0 ? (
              <p className="text-sm text-navy-500">No pricing ranges configured.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead className="bg-navy-50">
                    <tr>
                      {['Minimum power', 'Maximum power', 'Price (₹)', 'Status', 'Actions'].map(
                        (label) => (
                          <th className="p-2" key={label}>
                            {label}
                          </th>
                        )
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((range, i) => (
                      <tr className="border-b border-navy-100" key={i}>
                        {['min', 'max', 'price'].map((key) => (
                          <td key={key} className="p-1">
                            <Input
                              type="number"
                              aria-label={'Range ' + (i + 1) + ' ' + key}
                              required
                              min={key === 'price' ? 0 : field.min}
                              max={key === 'price' ? undefined : field.max}
                              step={key === 'price' ? 0.01 : field.step}
                              value={range[key]}
                              onChange={(e) =>
                                change(i, {
                                  [key]: e.target.value === '' ? '' : Number(e.target.value),
                                })
                              }
                            />
                          </td>
                        ))}
                        <td className="px-2">
                          <Checkbox
                            label="Active"
                            checked={range.isActive !== false}
                            onChange={(e) => change(i, { isActive: e.target.checked })}
                          />
                        </td>
                        <td>
                          <Button
                            type="button"
                            variant="ghost"
                            disabled={!range.packageId && rows.length === 1}
                            aria-label={'Delete range ' + (i + 1)}
                            onClick={() => {
                              if (
                                window.confirm('Delete this power range? Save to apply the change.')
                              )
                                save(rows.filter((_, j) => i !== j));
                            }}
                          >
                            Delete
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                save([
                  ...rows,
                  { powerType: mode.id, min: '', max: '', price: '', isActive: true },
                ])
              }
            >
              Add Power Range
            </Button>
          </>
        )}
      </CardBody>
    </Card>
  );
}
