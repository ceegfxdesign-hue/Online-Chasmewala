import { useEffect, useState } from 'react';
import { api } from '@/services/api';

// Send only the method for uploads. Files travel with the actual cart submission.
export function quoteRequest(productId, option, rx) {
  if (
    !productId ||
    !option?.baseType ||
    /^contact-[a-z-]+-(with-power|zero-power)-\d+-\d+/.test(option.type)
  )
    return '';
  const prescription =
    rx?.method === 'manual' ? rx : rx?.method ? { method: rx.method } : undefined;
  return JSON.stringify({
    productId,
    baseType: option.baseType,
    packageId: option.packageId,
    prescription,
  });
}

export async function requestLensQuote(request, signal) {
  const { productId, ...body } = JSON.parse(request);
  const response = await api.post('/products/' + productId + '/lens-quote', body, { signal });
  const quote = response.data.data;
  if (
    ![
      quote?.framePrice,
      quote?.lensPrice,
      quote?.unitPrice,
      quote?.powerPrice,
      quote?.modePrice,
      quote?.packagePrice,
    ].every(Number.isFinite)
  )
    throw new Error('Unable to verify lens pricing.');
  return quote;
}

export function useLensQuote(request) {
  const [result, setResult] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    setResult(null);
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const quote = await requestLensQuote(request, controller.signal);
        if (!controller.signal.aborted) setResult({ request, quote });
      } catch (error) {
        if (!controller.signal.aborted)
          setResult({ request, error: error.message || 'Cannot verify power pricing.' });
      }
    }, 220);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request, attempt]);
  const current = result?.request === request ? result : null;
  return {
    quote: current?.quote,
    error: current?.error,
    loading: !!request && !current,
    retry: () => retry((n) => n + 1),
  };
}
