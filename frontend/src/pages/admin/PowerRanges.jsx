import { useState } from 'react';
import { Button, Card, CardBody, Checkbox, Input, Select } from '@/components/ui';

export default function PowerRanges({ configuration, update }) {
  const [type, setType] = useState('');
  const [fieldId, setFieldId] = useState('');
  const modes = configuration.powerTypes.filter((t) => t.requiresPrescription && t.id);
  const mode = modes.find((t) => t.draftKey === type) || modes[0];
  const fields = configuration.prescriptionFields.filter(
    (f) =>
      f.key &&
      f.fieldType !== 'text' &&
      mode &&
      (!f.powerTypes?.length || f.powerTypes.includes(mode.id))
  );
  const field = fields.find((f) => f.draftKey === fieldId) || fields[0];
  const ranges = field?.ranges || [];
  const rows = ranges
    .map((range, index) => ({ range, index }))
    .filter(({ range }) => range.powerType === mode?.id);
  const save = (next) =>
    update('prescriptionFields', configuration.prescriptionFields.indexOf(field), 'ranges', next);
  const change = (index, patch) =>
    save(ranges.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const options = (list) =>
    list.map((item) => ({ value: item.draftKey, label: item.label || item.id || item.key }));
  return (
    <Card>
      <CardBody className="space-y-4">
        <h2 className="text-lg font-semibold">3. Power Range &amp; Pricing</h2>
        <p className="text-sm text-navy-500">
          Cover every increment without gaps or overlaps. Prices are added for each eye across all
          compatible packages. Enter 0 for a free range.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Select
            label="Power type"
            options={options(modes)}
            value={mode?.draftKey || ''}
            onChange={(e) => setType(e.target.value)}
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
        ) : (
          <>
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
                    {rows.map(({ range, index }, i) => (
                      <tr className="border-b border-navy-100" key={index}>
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
                                change(index, {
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
                            onChange={(e) => change(index, { isActive: e.target.checked })}
                          />
                        </td>
                        <td>
                          <Button
                            type="button"
                            variant="ghost"
                            aria-label={'Delete range ' + (i + 1)}
                            onClick={() => {
                              if (
                                window.confirm('Delete this power range? Save to apply the change.')
                              )
                                save(ranges.filter((_, j) => index !== j));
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
                  ...ranges,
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
