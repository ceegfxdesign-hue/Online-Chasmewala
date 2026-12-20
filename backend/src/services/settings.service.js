/** Store-wide configuration used by checkout and the admin panel. */
import { ApiError } from '../utils/ApiError.js';
import {
  cartRepository,
  productRepository,
  orderRepository,
  settingsRepository,
} from '../repositories/index.js';

export const settingsService = {
  async get() {
    let settings = await settingsRepository.findOne({ key: 'global' });
    if (!settings) settings = await settingsRepository.create({ key: 'global' });
    return settings;
  },
  async update(data) {
    const settings = await this.get();
    const { frameLensUpdatedAt, ...changes } = data;
    data = changes;
    if (Array.isArray(data?.frameLensConfiguration?.packages)) {
      const next = data.frameLensConfiguration;
      const current = settings.frameLensConfiguration;
      for (const type of current.powerTypes) {
        if (next.powerTypes.some((t) => t.id === type.id)) continue;
        const id = type.id;
        const linked = [...current.packages, ...current.prescriptionFields].some(
          (x) => x.powerTypes.includes(id) || x.ranges?.some((r) => r.powerType === id)
        );
        const reference = {
          $or: [
            { 'items.lensOption.baseType': id },
            { 'items.lensOption.type': new RegExp('^' + id + '(:|$)') },
          ],
        };
        if (
          linked ||
          (await productRepository.exists({ 'lensOptions.type': id })) ||
          (await cartRepository.exists(reference)) ||
          (await orderRepository.exists(reference))
        )
          throw ApiError.conflict('Power type ' + id + ' is referenced. Disable it instead.');
      }
      for (const field of current.prescriptionFields) {
        if (next.prescriptionFields.some((f) => f.key === field.key)) continue;
        const keys = [field.key, 'rightEye:' + field.key, 'leftEye:' + field.key];
        if (
          await cartRepository.exists({
            $or: keys.map((key) => ({ ['items.prescription.values.' + key]: { $exists: true } })),
          })
        )
          throw ApiError.conflict(
            'Field ' + field.key + ' is in an existing cart. Disable it instead.'
          );
      }
      data = {
        ...data,
        frameLensConfiguration: {
          ...data.frameLensConfiguration,
          packages: data.frameLensConfiguration.packages.map((pack) =>
            Array.isArray(pack.enabledProductTypes)
              ? { ...pack, enabledProductTypes: [...new Set(pack.enabledProductTypes)] }
              : pack
          ),
        },
      };
    }
    if (data.frameLensConfiguration) {
      const saved = await settingsRepository.updateOne(
        { _id: settings._id, updatedAt: frameLensUpdatedAt || settings.updatedAt },
        data
      );
      if (!saved) throw ApiError.conflict('Settings changed. Reload before saving.');
      return saved;
    }
    return settingsRepository.updateById(settings._id, data);
  },
};

export default settingsService;
