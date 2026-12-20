/**
 * Cart slice. Holds line items client-side with localStorage persistence so a
 * guest cart survives reloads. Lens prices are refreshed from the server.
 */
import { createSlice, nanoid } from '@reduxjs/toolkit';
import { loadState, saveState } from '@/lib/storage';

const persisted = loadState('cart', { items: [], coupon: null });

/** Stable identity for a line item (product + variant + lens choice). */
const lineKey = (item) =>
  `${item.productId}::${item.variantId || 'default'}::${item.lensOption?.type || 'none'}` +
  (item.rxId ? '::' + item.rxId : '');

const initialState = {
  items: (persisted.items || []).map((i) =>
    i.prescription && !i.rxId ? { ...i, rxId: nanoid() } : i
  ),
  coupon: persisted.coupon || null,
};

const cartSlice = createSlice({
  name: 'cart',
  initialState,
  reducers: {
    addToCart: {
      prepare(item) {
        return { payload: item.prescription ? { ...item, rxId: nanoid() } : item };
      },
      reducer(state, { payload: item }) {
        const existing = state.items.find(
          (i) =>
            lineKey({ ...i, rxId: null }) === lineKey({ ...item, rxId: null }) &&
            item.prescription?.method !== 'upload' &&
            JSON.stringify(i.prescription) === JSON.stringify(item.prescription)
        );
        if (existing) {
          if (
            existing.price !== item.price ||
            existing.lensOption?.price !== item.lensOption?.price
          )
            existing.priceChanged = true;
          existing.quantity += item.quantity || 1;
          existing.price = item.price;
          existing.lensOption = item.lensOption;
        } else state.items.push({ ...item, quantity: item.quantity || 1 });
      },
    },
    refreshLensPrices(state, { payload: updates }) {
      for (const { key, quote } of updates) {
        const item = state.items.find((i) => lineKey(i) === key);
        if (!item) continue;
        if (item.price !== quote.framePrice || item.lensOption.price !== quote.lensPrice) {
          item.priceChanged = true;
        }
        item.price = quote.framePrice;
        const { framePrice, modePrice, packagePrice, powerPrice, charges, lensPrice } = quote;
        item.lensOption = {
          ...item.lensOption,
          framePrice,
          modePrice,
          packagePrice,
          powerPrice,
          charges,
          price: lensPrice,
        };
      }
    },
    updateQuantity(state, action) {
      const { key, quantity } = action.payload;
      const item = state.items.find((i) => lineKey(i) === key);
      if (item) item.quantity = Math.max(1, quantity);
    },
    removeFromCart(state, action) {
      state.items = state.items.filter((i) => lineKey(i) !== action.payload);
    },
    applyCoupon(state, action) {
      state.coupon = action.payload; // { code, discount }
    },
    removeCoupon(state) {
      state.coupon = null;
    },
    clearCart(state) {
      state.items = [];
      state.coupon = null;
    },
    replaceCart(state, action) {
      state.items = action.payload.items || [];
      state.coupon = action.payload.coupon || null;
    },
  },
});

export const {
  addToCart,
  refreshLensPrices,
  updateQuantity,
  removeFromCart,
  applyCoupon,
  removeCoupon,
  clearCart,
  replaceCart,
} = cartSlice.actions;

// Persist cart on every change.
export const persistCart = (store) => (next) => (action) => {
  const result = next(action);
  if (action.type?.startsWith('cart/')) {
    const { items, coupon } = store.getState().cart;
    saveState('cart', { items, coupon });
  }
  return result;
};

export const cartLineKey = lineKey;

export const selectCartItems = (state) => state.cart.items;
export const selectCartCount = (state) => state.cart.items.reduce((sum, i) => sum + i.quantity, 0);
export const selectCartSubtotal = (state) =>
  state.cart.items.reduce((sum, i) => sum + (i.price + (i.lensOption?.price || 0)) * i.quantity, 0);
export const selectCoupon = (state) => state.cart.coupon;

export default cartSlice.reducer;
