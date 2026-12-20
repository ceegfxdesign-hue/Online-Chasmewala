import { renderHook, waitFor } from '@testing-library/react';
import { Provider, useSelector } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { it, vi, expect } from 'vitest';
import cart, { addToCart, selectCartItems, selectCartSubtotal } from './cartSlice';
import { useCartLensPrices } from './useCartLensPrices';

const post = vi.hoisted(() => vi.fn());
vi.mock('@/services/api', () => ({ api: { post } }));

it('rechecks a persisted upload without sending the file or its client price', async () => {
  const store = configureStore({ reducer: { cart } });
  store.dispatch(
    addToCart({
      productId: 'frame',
      price: 1200,
      quantity: 2,
      lensOption: { baseType: 'vision', type: 'vision:pack', price: 1, packageId: 'pack' },
      prescription: { method: 'upload', fileName: 'eye.pdf', fileData: 'sensitive' },
    })
  );
  post.mockResolvedValueOnce({
    data: {
      data: {
        framePrice: 1200,
        modePrice: 0,
        packagePrice: 300,
        powerPrice: 0,
        lensPrice: 300,
        unitPrice: 1500,
      },
    },
  });
  const { result } = renderHook(() => useCartLensPrices(useSelector(selectCartItems)), {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  expect(result.current.blocked).toBe(true);
  await waitFor(() => expect(result.current.blocked).toBe(false));
  expect(result.current.message).toMatch(/changed/);
  expect(post).toHaveBeenCalledOnce();
  expect(post.mock.calls[0][1]).toEqual({
    baseType: 'vision',
    packageId: 'pack',
    prescription: { method: 'upload' },
  });
  expect(selectCartSubtotal(store.getState())).toBe(3000);
});
