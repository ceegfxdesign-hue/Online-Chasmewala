import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { cartLineKey, refreshLensPrices } from './cartSlice';
import { quoteRequest, requestLensQuote } from './lensQuote';

export function useCartLensPrices(items, open = true) {
  const dispatch = useDispatch();
  const [result, setResult] = useState(null);
  const requests = open
    ? items
        .map((item) => ({
          key: cartLineKey(item),
          quantity: item.quantity,
          request: quoteRequest(item.productId, item.lensOption, item.prescription),
        }))
        .filter((line) => line.request)
    : [];
  const signature = requests.length ? JSON.stringify(requests) : '';
  useEffect(() => {
    setResult(null);
    if (!signature) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const updates = await Promise.all(
          JSON.parse(signature).map(async ({ key, request }) => ({
            key,
            quote: await requestLensQuote(request, controller.signal),
          }))
        );
        if (!controller.signal.aborted) {
          dispatch(refreshLensPrices(updates));
          setResult({ signature });
        }
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ signature, error: error.message || 'Review your lens selections.' });
      }
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [dispatch, signature]);
  if (signature && result?.signature !== signature)
    return { blocked: true, message: 'Checking lens prices…' };
  if (signature && result?.error)
    return {
      blocked: true,
      message: result.error + ' Review your lens selections or reload to retry.',
    };
  return {
    blocked: false,
    message: items.some((item) => item.priceChanged)
      ? 'Pricing changed. Review the updated subtotal at checkout.'
      : '',
  };
}
