import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Helmet } from 'react-helmet-async';
import { z } from 'zod';
import { FiMapPin, FiCreditCard, FiTruck, FiZap, FiLock } from 'react-icons/fi';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Radio } from '@/components/ui/Radio';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { OrderSummary } from '@/components/cart/OrderSummary';
import { zodResolver } from '@/lib/validators';
import {
  useMergeCartMutation,
  useCreatePaymentIntentMutation,
  usePlaceOrderMutation,
  useQuoteOrderMutation,
} from '@/features/cart/cartApi';
import { useGetShippingSettingsQuery } from '@/features/settings/settingsApi';
import {
  selectCartItems,
  selectCartSubtotal,
  selectCoupon,
  clearCart,
} from '@/features/cart/cartSlice';
import { selectIsAuthenticated, selectUser } from '@/features/auth/authSlice';
import { useToast } from '@/contexts/ToastContext';
import { formatPrice, extractErrorMessage } from '@/lib/format';
import { loadRazorpayScript } from '@/lib/razorpay';
import { ROUTES } from '@/constants/routes';
import { cn } from '@/utils/cn';

const DEFAULT_FREE_SHIPPING = 1800;
const DEFAULT_SHIPPING = { standard: 79, express: 179 };

const addressSchema = z.object({
  fullName: z.string().min(2, 'Enter your full name'),
  phone: z.string().regex(/^[0-9]{10}$/, 'Enter a valid 10-digit phone'),
  line1: z.string().min(3, 'Enter your address'),
  line2: z.string().optional(),
  city: z.string().min(2, 'Enter your city'),
  state: z.string().min(2, 'Enter your state'),
  pincode: z.string().regex(/^\d{6}$/, 'Enter a valid 6-digit pincode'),
});

const PAYMENT_METHODS = [
  { value: 'card', label: 'Credit / Debit Card', icon: FiCreditCard },
  { value: 'upi', label: 'UPI', icon: FiZap },
  { value: 'netbanking', label: 'Net Banking', icon: FiLock },
  { value: 'cod', label: 'Cash on Delivery', icon: FiTruck },
];

export default function CheckoutPage() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();
  const isAuth = useSelector(selectIsAuthenticated);
  const user = useSelector(selectUser);
  const items = useSelector(selectCartItems);
  const subtotal = useSelector(selectCartSubtotal);
  const coupon = useSelector(selectCoupon);
  const hadCartItems = useRef(items.length > 0);

  const [deliveryMethod, setDeliveryMethod] = useState('standard');
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [isProcessing, setIsProcessing] = useState(false);

  const { data: shippingSettings } = useGetShippingSettingsQuery();
  const freeShippingThreshold = shippingSettings?.freeShippingThreshold ?? DEFAULT_FREE_SHIPPING;
  const standardFee = shippingSettings?.standardShippingFee ?? DEFAULT_SHIPPING.standard;
  const expressFee = shippingSettings?.expressShippingFee ?? DEFAULT_SHIPPING.express;
  const taxPercent = shippingSettings?.taxPercent ?? 0;

  const [mergeCart] = useMergeCartMutation();
  const [quoteOrder] = useQuoteOrderMutation();
  const [review, setReview] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [paymentWarning, setPaymentWarning] = useState('');
  const [accepted, setAccepted] = useState('');
  const request = useMemo(
    () => ({ items, deliveryMethod, couponCode: coupon?.code, refresh }),
    [items, deliveryMethod, coupon?.code, refresh]
  );
  const quoteData = review?.request === request ? review.data : null;
  const quoteError = review?.request === request ? review.error : null;
  const changed = quoteData?.items.some(
    (line, i) =>
      items[i]?.priceChanged ||
      line.quantity !== items[i]?.quantity ||
      Math.round(line.unitPrice * 100) !==
        Math.round((items[i]?.price + (items[i]?.lensOption?.price || 0)) * 100)
  );
  const ready =
    !paymentWarning && !!quoteData?.quoteId && (!changed || accepted === quoteData.quoteId);
  const [createPaymentIntent, { isLoading: preparingPayment }] = useCreatePaymentIntentMutation();
  const [placeOrder, { isLoading: placing }] = usePlaceOrderMutation();
  const isSubmitting = placing || preparingPayment || isProcessing;

  // Serialize server cart replacements so an older request cannot win a race.
  const syncedCart = useRef(null);
  const sync = useRef(Promise.resolve());
  useEffect(() => {
    if (!isAuth || !request.items.length) return;
    let active = true;
    setAccepted('');
    sync.current = sync.current.then(async () => {
      if (!active) return;
      try {
        // Changes to delivery and coupon need a fresh quote, not another file upload.
        const previous = syncedCart.current;
        if (
          previous?.items !== request.items ||
          previous.refresh !== request.refresh ||
          previous.user !== user?._id
        ) {
          const cart = await mergeCart(
            request.items.map(
              ({ productId, variantId, color, quantity, lensOption, prescription }) => ({
                productId,
                variantId,
                color,
                quantity,
                lensOption,
                prescription,
              })
            )
          ).unwrap();
          syncedCart.current = {
            items: request.items,
            refresh: request.refresh,
            user: user?._id,
            ids: cart.items.map((line) => line._id),
          };
        }
        const { ids } = syncedCart.current;
        if (!active) return;
        const data = await quoteOrder({
          deliveryMethod: request.deliveryMethod,
          couponCode: request.couponCode,
        }).unwrap();
        if (
          !data.quoteId ||
          data.items.length !== ids.length ||
          data.items.some((line, i) => line._id !== ids[i])
        )
          throw new Error('Cart changed. Refresh the quote before paying.');
        if (active) setReview({ request, data });
      } catch (error) {
        if (active)
          setReview({ request, error: error.message || 'Unable to verify cart pricing.' });
      }
    });
    return () => {
      active = false;
    };
  }, [request, isAuth, mergeCart, quoteOrder, user?._id]);

  const defaultAddress = user?.addresses?.find((a) => a.isDefault) || user?.addresses?.[0];
  const {
    register: field,
    handleSubmit,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(addressSchema),
    defaultValues: defaultAddress
      ? {
          fullName: defaultAddress.fullName,
          phone: defaultAddress.phone,
          line1: defaultAddress.line1,
          line2: defaultAddress.line2 || '',
          city: defaultAddress.city,
          state: defaultAddress.state,
          pincode: defaultAddress.pincode,
        }
      : { fullName: user?.name || '' },
  });

  if (!isAuth) return <Navigate to={ROUTES.login} replace state={{ from: ROUTES.checkout }} />;
  if (items.length === 0 && !hadCartItems.current) return <Navigate to={ROUTES.cart} replace />;

  const discount = quoteData?.pricing ? quoteData.pricing.discount : coupon?.discount || 0;
  const calculatedSubtotal = quoteData?.pricing ? quoteData.pricing.subtotal : subtotal;
  const afterDiscount = Math.max(0, calculatedSubtotal - discount);
  const shippingFee =
    quoteData?.pricing !== undefined
      ? quoteData.pricing.shippingFee
      : deliveryMethod === 'express'
        ? expressFee
        : afterDiscount >= freeShippingThreshold
          ? 0
          : standardFee;
  const tax = quoteData?.pricing
    ? quoteData.pricing.tax
    : Math.round((afterDiscount * taxPercent) / 100);
  const total =
    quoteData?.pricing !== undefined ? quoteData.pricing.total : afterDiscount + shippingFee + tax;

  const handleOrderCompletion = (order) => {
    toast.success('Order placed successfully!');
    navigate(ROUTES.orderSuccess(order.orderNumber), { state: { order } });
    dispatch(clearCart());
  };

  const onSubmit = async (address) => {
    if (!ready || isSubmitting) return;
    const quoteId = quoteData.quoteId;
    try {
      setIsProcessing(true);

      if (paymentMethod === 'cod') {
        const order = await placeOrder({
          quoteId,
          shippingAddress: { ...address, country: 'India' },
          deliveryMethod,
          couponCode: coupon?.code,
          paymentMethod,
          paymentToken: undefined,
        }).unwrap();

        handleOrderCompletion(order);
        return;
      }

      // Online payment (Card, UPI, Netbanking): create intent
      const intent = await createPaymentIntent({
        quoteId,
        deliveryMethod,
        couponCode: coupon?.code,
      }).unwrap();

      if (intent.provider === 'razorpay') {
        const loaded = await loadRazorpayScript();
        if (!loaded) {
          toast.error(
            'Could not load Razorpay checkout. Please check your connection or choose Cash on Delivery.'
          );
          setIsProcessing(false);
          return;
        }

        const rzp = new window.Razorpay({
          key: intent.keyId,
          amount: intent.amount,
          currency: intent.currency || 'INR',
          name: 'Online Chasmewala',
          description: 'Eyewear & Optical Order',
          image: '/brand-logo.jpeg',
          order_id: intent.orderId,
          prefill: {
            name: address.fullName,
            contact: address.phone,
            email: user?.email || '',
          },
          notes: {
            deliveryMethod,
            address: `${address.line1}, ${address.city}`,
          },
          theme: {
            color: '#00A6A6',
          },
          handler: async (response) => {
            try {
              setIsProcessing(true);
              const order = await placeOrder({
                quoteId,
                shippingAddress: { ...address, country: 'India' },
                deliveryMethod,
                couponCode: coupon?.code,
                paymentMethod,
                paymentToken: JSON.stringify(response),
              }).unwrap();

              handleOrderCompletion(order);
            } catch (err) {
              if (err?.status === 402) {
                navigate(ROUTES.orderFailed, {
                  state: { reason: err.message || 'Payment verification failed' },
                });
              } else {
                setPaymentWarning(
                  'Payment confirmation needs review. Check your orders and contact support before paying again. Payment reference ' +
                    response.razorpay_payment_id
                );
              }
            } finally {
              setIsProcessing(false);
            }
          },
          modal: {
            ondismiss: () => {
              toast.info('Payment cancelled.');
              setIsProcessing(false);
            },
          },
        });

        rzp.on('payment.failed', (response) => {
          toast.error(response?.error?.description || 'Payment failed. Please try again.');
          setIsProcessing(false);
        });

        rzp.open();
      } else {
        // Mock payment provider fallback (for testing without live credentials)
        const order = await placeOrder({
          quoteId,
          shippingAddress: { ...address, country: 'India' },
          deliveryMethod,
          couponCode: coupon?.code,
          paymentMethod,
          paymentToken: 'tok_ok',
        }).unwrap();

        handleOrderCompletion(order);
      }
    } catch (err) {
      if (err?.status === 409 || err?.status === 422) setRefresh((n) => n + 1);
      setIsProcessing(false);
      if (err?.status === 402) {
        navigate(ROUTES.orderFailed, { state: { reason: err.message } });
      } else {
        toast.error(extractErrorMessage(err, 'Could not place your order'));
      }
    }
  };

  return (
    <>
      <Helmet>
        <title>Checkout · Online Chasmewala</title>
      </Helmet>

      <div className="container-page py-8">
        <Breadcrumb
          className="mb-4"
          items={[
            { label: 'Home', to: ROUTES.home },
            { label: 'Cart', to: ROUTES.cart },
            { label: 'Checkout' },
          ]}
        />
        <h1 className="mb-6 text-h2 text-navy-900">Checkout</h1>

        <form onSubmit={handleSubmit(onSubmit)} className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="space-y-6">
            {/* Address */}
            <section className="rounded-2xl bg-surface p-6 shadow-card">
              <h2 className="mb-4 flex items-center gap-2 text-h4 text-navy-900">
                <FiMapPin className="text-brand-500" /> Shipping Address
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input label="Full name" error={errors.fullName?.message} {...field('fullName')} />
                <Input label="Phone" type="tel" error={errors.phone?.message} {...field('phone')} />
                <Input
                  containerClassName="sm:col-span-2"
                  label="Address line 1"
                  error={errors.line1?.message}
                  {...field('line1')}
                />
                <Input
                  containerClassName="sm:col-span-2"
                  label="Address line 2 (optional)"
                  {...field('line2')}
                />
                <Input label="City" error={errors.city?.message} {...field('city')} />
                <Input label="State" error={errors.state?.message} {...field('state')} />
                <Input label="Pincode" error={errors.pincode?.message} {...field('pincode')} />
              </div>
            </section>

            {/* Delivery */}
            <section className="rounded-2xl bg-surface p-6 shadow-card">
              <h2 className="mb-4 flex items-center gap-2 text-h4 text-navy-900">
                <FiTruck className="text-brand-500" /> Delivery Method
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  {
                    value: 'standard',
                    label: 'Standard',
                    desc: '4–7 business days',
                    fee: afterDiscount >= freeShippingThreshold ? 'FREE' : formatPrice(standardFee),
                  },
                  {
                    value: 'express',
                    label: 'Express',
                    desc: '2–3 business days',
                    fee: formatPrice(expressFee),
                  },
                ].map((opt) => (
                  <label
                    key={opt.value}
                    className={cn(
                      'flex cursor-pointer items-start justify-between rounded-xl border p-4 transition-colors',
                      deliveryMethod === opt.value
                        ? 'border-brand-500 bg-brand-50'
                        : 'border-navy-200'
                    )}
                  >
                    <Radio
                      name="delivery"
                      checked={deliveryMethod === opt.value}
                      onChange={() => setDeliveryMethod(opt.value)}
                      label={opt.label}
                      description={opt.desc}
                    />
                    <span className="text-sm font-semibold text-navy-900">{opt.fee}</span>
                  </label>
                ))}
              </div>
            </section>

            {/* Payment */}
            <section className="rounded-2xl bg-surface p-6 shadow-card">
              <h2 className="mb-4 flex items-center gap-2 text-h4 text-navy-900">
                <FiCreditCard className="text-brand-500" /> Payment Method
              </h2>
              <div className="space-y-2">
                {PAYMENT_METHODS.map((m) => (
                  <label
                    key={m.value}
                    className={cn(
                      'flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition-colors',
                      paymentMethod === m.value ? 'border-brand-500 bg-brand-50' : 'border-navy-200'
                    )}
                  >
                    <Radio
                      name="payment"
                      checked={paymentMethod === m.value}
                      onChange={() => setPaymentMethod(m.value)}
                    />
                    <m.icon className="h-5 w-5 text-navy-500" />
                    <span className="text-sm font-medium text-navy-800">{m.label}</span>
                  </label>
                ))}
              </div>
              {paymentMethod !== 'cod' && (
                <p className="mt-3 flex items-center gap-1.5 text-xs text-navy-400">
                  <FiLock className="h-3.5 w-3.5" /> Razorpay Test Mode — safe card and UPI
                  payments.
                </p>
              )}
            </section>
          </div>

          {/* Summary */}
          <div>
            <OrderSummary
              subtotal={calculatedSubtotal}
              discount={discount}
              couponCode={coupon?.code}
              shippingFee={shippingFee}
              tax={tax}
              total={total}
              freeShippingThreshold={freeShippingThreshold}
              className="sticky top-24"
            >
              {paymentWarning && (
                <p role="alert" className="my-2 text-error">
                  {paymentWarning}
                </p>
              )}
              {quoteError ? (
                <div role="alert" className="mt-3 text-sm text-error">
                  {quoteError}{' '}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setRefresh((n) => n + 1)}
                  >
                    Retry
                  </button>
                </div>
              ) : !quoteData ? (
                <p role="status">Checking prices…</p>
              ) : (
                <>
                  {quoteData.items
                    .filter((line) => line.lensOption?.baseType)
                    .map((line) => (
                      <p key={line._id} className="mt-2 text-sm text-navy-600">
                        {line.product.name} · {line.lensOption.label} × {line.quantity} ·{' '}
                        {formatPrice(line.lineTotal)}
                        {line.lensOption.powerPrice > 0 &&
                          ' (includes ' +
                            formatPrice(line.lensOption.powerPrice * line.quantity) +
                            ' eye power)'}
                      </p>
                    ))}
                  {changed && (
                    <label className="mt-3 flex gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        checked={accepted === quoteData.quoteId}
                        onChange={(e) => setAccepted(e.target.checked ? quoteData.quoteId : '')}
                      />
                      I accept the updated cart subtotal of {formatPrice(calculatedSubtotal)}.
                    </label>
                  )}
                </>
              )}
              <Button
                type="submit"
                disabled={!ready}
                fullWidth
                size="lg"
                className="mt-5"
                loading={isSubmitting}
                leftIcon={<FiLock />}
              >
                Place Order · {formatPrice(total)}
              </Button>
              <p className="mt-3 text-center text-xs text-navy-400">
                By placing your order you agree to our Terms & Conditions.
              </p>
            </OrderSummary>
          </div>
        </form>
      </div>
    </>
  );
}
