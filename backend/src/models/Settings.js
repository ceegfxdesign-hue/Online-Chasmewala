import { DEFAULT_FRAME_LENS_CONFIGURATION, LENS_PACKAGE_PRODUCT_TYPES } from '../constants/frameLenses.js';
export { DEFAULT_FRAME_LENS_CONFIGURATION, LENS_PACKAGE_PRODUCT_TYPES } from '../constants/frameLenses.js';
import mongoose from 'mongoose';

export const DEFAULT_TRUST_BENEFITS = [
  { title: '100% Original Brands', subtitle: 'Guaranteed authenticity' },
  { title: '14-Day Return Policy', subtitle: 'Hassle-free returns' },
  { title: '1-Year Warranty On Frames', subtitle: 'Quality you can trust' },
  { title: 'Free Shipping', subtitle: 'Above ₹999' },
];

export const DEFAULT_ANNOUNCEMENT_ITEMS = [
  { text: 'Free shipping on orders above ₹999', icon: 'truck' },
  { text: 'Easy 14-day returns', icon: 'refresh' },
  { text: '1-year warranty on frames', icon: 'shield' },
];

export const DEFAULT_NAVIGATION_MENUS = [
  {
    key: 'eyeglasses',
    label: 'Eyeglasses',
    slug: 'eyeglasses',
    columns: [
      { title: 'Shop by Gender', links: [{ label: 'Men', to: '/products?category=eyeglasses&gender=men' }, { label: 'Women', to: '/products?category=eyeglasses&gender=women' }, { label: 'Unisex', to: '/products?category=eyeglasses&gender=unisex' }] },
      { title: 'Shop by Shape', links: [{ label: 'Rectangle', to: '/products?category=eyeglasses&frameShape=rectangle' }, { label: 'Round', to: '/products?category=eyeglasses&frameShape=round' }, { label: 'Cat-Eye', to: '/products?category=eyeglasses&frameShape=cat-eye' }, { label: 'Wayfarer', to: '/products?category=eyeglasses&frameShape=wayfarer' }] },
      { title: 'Shop by Type', links: [{ label: 'Full Rim', to: '/products?category=eyeglasses&frameType=full-rim' }, { label: 'Half Rim', to: '/products?category=eyeglasses&frameType=half-rim' }, { label: 'Rimless', to: '/products?category=eyeglasses&frameType=rimless' }] },
    ],
  },
  {
    key: 'sunglasses',
    label: 'Sunglasses',
    slug: 'sunglasses',
    columns: [
      { title: 'Shop by Gender', links: [{ label: 'Men', to: '/products?category=sunglasses&gender=men' }, { label: 'Women', to: '/products?category=sunglasses&gender=women' }] },
      { title: 'Popular Styles', links: [{ label: 'Aviator', to: '/products?category=sunglasses&frameShape=aviator' }, { label: 'Wayfarer', to: '/products?category=sunglasses&frameShape=wayfarer' }, { label: 'Round', to: '/products?category=sunglasses&frameShape=round' }] },
      { title: 'Features', links: [{ label: 'Polarized', to: '/products?category=sunglasses&polarized=true' }, { label: 'UV Protection', to: '/products?category=sunglasses&uvProtection=true' }] },
    ],
  },
  {
    key: 'contact-lenses',
    label: 'Contact Lenses',
    slug: 'contact-lenses',
    columns: [
      { title: 'Clear Contacts', links: [{ label: 'Distance Power', to: '/products?category=contact-lenses&contactLensType=clear&powerType=with-power' }, { label: 'Toric / Cylindrical', to: '/products?category=contact-lenses&contactLensType=clear&lensType=toric' }, { label: 'Multifocal', to: '/products?category=contact-lenses&contactLensType=clear&lensType=multifocal' }] },
      { title: 'Colour Contacts', links: [{ label: 'Zero Power', to: '/products?category=contact-lenses&contactLensType=color&powerType=zero-power' }, { label: 'With Power', to: '/products?category=contact-lenses&contactLensType=color&powerType=with-power' }] },
      { title: 'Solutions & Accessories', links: [{ label: 'Solutions', to: '/products?category=contact-lenses&contactLensType=solution' }, { label: 'Accessories', to: '/products?category=contact-lenses&contactLensType=accessory' }] },
    ],
  },
];

const trustBenefitSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    subtitle: { type: String, required: true, trim: true, maxlength: 160 },
  },
  { _id: false }
);

const announcementItemSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 140 },
    icon: {
      type: String,
      enum: ['truck', 'refresh', 'shield', 'star', 'zap', 'gift'],
      default: 'shield',
    },
  },
  { _id: false }
);

const navigationLinkSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 60 },
    to: { type: String, required: true, trim: true, maxlength: 300 },
  },
  { _id: false }
);

const navigationColumnSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    links: {
      type: [navigationLinkSchema],
      required: true,
      validate: {
        validator: (links) => links.length >= 1 && links.length <= 12,
        message: 'Between 1 and 12 navigation links are required per column',
      },
    },
  },
  { _id: false }
);

const navigationMenuSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, enum: ['eyeglasses', 'sunglasses', 'contact-lenses'] },
    label: { type: String, required: true, trim: true, maxlength: 40 },
    slug: { type: String, required: true, trim: true, maxlength: 80 },
    columns: {
      type: [navigationColumnSchema],
      required: true,
      validate: {
        validator: (columns) => columns.length >= 1 && columns.length <= 4,
        message: 'Between 1 and 4 navigation columns are required per menu',
      },
    },
  },
  { _id: false }
);

const frameLensPowerTypeSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 60 },
    subtitle: { type: String, trim: true, maxlength: 140 },
    price: { type: Number, min: 0, default: 0 },
    badge: String, badgeColor: String, icon: String, iconBgColor: String, autoAdvance: Boolean, order: Number,
    requiresPrescription: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const frameLensPackageSchema = new mongoose.Schema(
  {
    id: { type: String, required: true, trim: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 2000 },
    features: { type: [String], default: undefined }, badge: String, categories: { type: [String], default: undefined }, imageUrl: String, isRecommended: Boolean, order: Number,
    ribbonText: String, ribbonColor: { type: String, enum: ['blue', 'red', 'green', 'none'] },
    warranty: String, mrp: { type: Number, min: 0 }, couponText: String,
    detailImageUrl: String, comparisonImageUrl: String,
    detailFeatures: { type: [new mongoose.Schema({ title: String, description: String, imageUrl: String }, { _id: false })], default: undefined },
    featureIcons: { type: [String], default: undefined }, videoUrl: String,
    price: { type: Number, min: 0, default: 0 },
    powerTypes: [{ type: String, trim: true }],
    enabledProductTypes: {
      type: [{ type: String, enum: LENS_PACKAGE_PRODUCT_TYPES }],
      default: undefined,
    },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const frameLensPrescriptionFieldSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true, maxlength: 60 },
    label: { type: String, required: true, trim: true, maxlength: 60 },
    min: { type: Number, default: -3 },
    max: { type: Number, default: 3 },
    step: { type: Number, min: 0.01, default: 0.25 },
    order: Number,
    ranges: { type: [new mongoose.Schema({
      powerType: {type:String, required:true}, packageId: String, min: {type:Number,required:true},
      max: {type:Number,required:true}, price: {type:Number,min:0,required:true},
      isActive: {type:Boolean,default:true}
    }, {_id:false})], default:undefined },
    fieldType: String, placeholder: String, helpText: String,
    scope: { type: String, enum: ['per-eye', 'shared'], default: 'per-eye' },
    required: { type: Boolean, default: false },
    powerTypes: [{ type: String, trim: true }],
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);


/**
 * Singleton store settings, editable from the admin panel. Access via
 * `Settings.getSingleton()`.
 */
const settingsSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'global', unique: true },
    storeName: { type: String, default: 'Online Chasmewala' },
    supportEmail: { type: String, default: 'support@onlinechasmewala.com' },
    supportPhone: { type: String, default: '+91 90000 00000' },
    storeAddress: { type: String, default: 'MG Road, Bengaluru, Karnataka 560001' },
    businessHoursTitle: { type: String, default: 'Open every day' },
    businessHoursText: { type: String, default: 'Customer support is available from 9:00 AM to 8:00 PM.' },
    whatsappNumber: { type: String, default: '+91 90000 00000' },
    currency: { type: String, default: 'INR' },
    freeShippingThreshold: { type: Number, default: 1800 },
    standardShippingFee: { type: Number, default: 79 },
    expressShippingFee: { type: Number, default: 179 },
    taxPercent: { type: Number, default: 0 }, // GST handled inclusive by default
    announcement: { type: String, default: 'Free shipping on orders above ₹999 · Easy 14-day returns' },
    // Small promotional messages shown above the storefront navigation. Admins
    // can add, remove and reorder these without requiring a frontend deploy.
    announcementItems: {
      type: [announcementItemSchema],
      default: () => DEFAULT_ANNOUNCEMENT_ITEMS.map((item) => ({ ...item })),
      validate: {
        validator: (items) => items.length >= 1 && items.length <= 12,
        message: 'Between 1 and 12 announcement items are required',
      },
    },
    socialLinks: {
      instagram: String,
      facebook: String,
      twitter: String,
      youtube: String,
    },
    // Home-page category cards. The admin can replace these six images without
    // rebuilding the storefront.
    homeCategoryImages: {
      eyeglasses: {
        men: { type: String, default: '' },
        women: { type: String, default: '' },
        kids: { type: String, default: '' },
      },
      sunglasses: {
        men: { type: String, default: '' },
        women: { type: String, default: '' },
        kids: { type: String, default: '' },
      },
      styles: {
        wayfarer: { type: String, default: '' },
        round: { type: String, default: '' },
        rectangle: { type: String, default: '' },
        catEye: { type: String, default: '' },
      },
    },
    trustBenefits: {
      type: [trustBenefitSchema],
      default: () => DEFAULT_TRUST_BENEFITS.map((benefit) => ({ ...benefit })),
      validate: {
        validator: (benefits) => benefits.length >= 1 && benefits.length <= 12,
        message: 'Between 1 and 12 trust benefits are required',
      },
    },
    navigationMenus: {
      type: [navigationMenuSchema],
      default: () => DEFAULT_NAVIGATION_MENUS.map((menu) => ({ ...menu })),
      validate: {
        validator: (menus) => menus.length === 3,
        message: 'Exactly three navigation menus are required',
      },
    },
    frameLensConfiguration: {
      packageCategories: { type: [new mongoose.Schema({ id: String, label: String, order: Number, isActive: Boolean }, { _id: false })], default: () => DEFAULT_FRAME_LENS_CONFIGURATION.packageCategories },
      generalSettings: { type: new mongoose.Schema({ uiText: { type: Object }, drawerTitle: String, stepLabels: [String], learnMoreUrl: String, showRunningTotal: Boolean, ctaText: String, noPrescriptionMessage: String, autoAdvance: Boolean }, { _id: false }), default: () => DEFAULT_FRAME_LENS_CONFIGURATION.generalSettings },
      powerTypes: { type: [frameLensPowerTypeSchema], default: () => DEFAULT_FRAME_LENS_CONFIGURATION.powerTypes.map((item) => ({ ...item })) },
      packages: {
        type: [frameLensPackageSchema],
        default: () =>
          DEFAULT_FRAME_LENS_CONFIGURATION.packages.map((item) => ({
            ...item,
            powerTypes: [...item.powerTypes],
            enabledProductTypes: [...item.enabledProductTypes],
          })),
      },
      prescriptionFields: { type: [frameLensPrescriptionFieldSchema], default: () => DEFAULT_FRAME_LENS_CONFIGURATION.prescriptionFields.map((item) => ({ ...item, powerTypes: [...item.powerTypes] })) },
    },
  },
  { timestamps: true }
);

settingsSchema.statics.getSingleton = async function getSingleton() {
  let doc = await this.findOne({ key: 'global' });
  if (!doc) doc = await this.create({ key: 'global' });
  return doc;
};

export const Settings = mongoose.model('Settings', settingsSchema);
export default Settings;
