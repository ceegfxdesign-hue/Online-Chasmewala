import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { Helmet } from 'react-helmet-async';
import {
  FiHeart,
  FiShoppingBag,
  FiZap,
  FiShare2,
  FiTruck,
  FiShield,
  FiRefreshCw,
  FiMinus,
  FiPlus,
  FiCheck,
  FiGift,
} from 'react-icons/fi';
import { useGetProductBySlugQuery, useGetRelatedProductsQuery } from '@/features/products/productApi';
import { ProductGallery } from '@/components/product/ProductGallery';
import { LensSelectionDrawer } from '@/components/product/LensSelectionDrawer';
import { ContactLensConfigurator } from '@/components/product/ContactLensConfigurator';
import { ReviewsSection } from '@/components/product/ReviewsSection';
import { ProductCarousel } from '@/components/product/ProductCarousel';
import { PincodeChecker } from '@/components/product/PincodeChecker';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { RatingStars } from '@/components/ui/RatingStars';
import { Tabs } from '@/components/ui/Tabs';
import { Breadcrumb } from '@/components/ui/Breadcrumb';
import { Loader } from '@/components/ui/Loader';
import { EmptyState } from '@/components/ui/EmptyState';
import { addToCart } from '@/features/cart/cartSlice';
import { toggleWishlist } from '@/features/wishlist/wishlistSlice';
import { pushRecentlyViewed, selectRecentlyViewed } from '@/features/recentlyViewed/recentlyViewedSlice';
import { openCartDrawer } from '@/features/ui/uiSlice';
import { useGetOffersQuery } from '@/features/cart/cartApi';
import { useGetFrameLensConfigurationQuery } from '@/features/settings/settingsApi';
import {
  activeSorted,
  isPackageAllowedForProduct,
  normalizeFrameLenses,
  resolveProductType,
} from '@/lib/frameLenses';
import { useToast } from '@/contexts/ToastContext';
import { formatPrice, titleCase } from '@/lib/format';
import { absoluteUrl } from '@/lib/seo';
import { ROUTES } from '@/constants/routes';
import { cn } from '@/utils/cn';

/** Build lens options for eligible frame products (eyeglasses and sunglasses). */
function lensOptionsFor(product, isFrameWithLenses, frameLensConfiguration) {
  if (!isFrameWithLenses) return [];
  if (frameLensConfiguration?.powerTypes?.length) return frameLensConfiguration.powerTypes
    .filter((option) => option.isActive !== false)
    .map((option) => ({ type: option.id, label: option.label, subtitle: option.subtitle, price: Number(option.price || 0), requiresPrescription: option.requiresPrescription }));
  if (product.lensOptions?.length) return product.lensOptions;
  return [
    { type: 'single-vision', label: 'With Power', subtitle: 'Positive, negative or cylindrical', price: 0 },
    { type: 'zero-power', label: 'Zero Power', subtitle: 'Screen glasses with no prescription', price: 0 },
    { type: 'progressive', label: 'Progressive / Bifocals', subtitle: 'Two powers in one lens', price: 1200 },
    { type: 'frame-only', label: 'Frame Only', subtitle: 'With no lenses', price: 0 },
  ];
}

function Spec({ label, value }) {
  if (!value && value !== 0) return null;
  return (
    <div className="flex justify-between gap-4 border-b border-navy-100 py-2.5 text-sm">
      <span className="text-navy-400">{label}</span>
      <span className="font-medium text-navy-800">{value}</span>
    </div>
  );
}

export default function ProductDetailsPage() {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const toast = useToast();

  const { data: product, isLoading, isError } = useGetProductBySlugQuery(slug);
  const { data: related } = useGetRelatedProductsQuery(slug, { skip: !slug });
  const { data: offers = [] } = useGetOffersQuery();
  const { data: frameLensConfiguration } = useGetFrameLensConfigurationQuery();
  const recentlyViewed = useSelector(selectRecentlyViewed);
  const wishlisted = useSelector((s) => product && s.wishlist.items.some((i) => i.productId === product._id));

  const [variantIdx, setVariantIdx] = useState(0);
  const [lens, setLens] = useState(null);
  const [prescription, setPrescription] = useState(null);
  const [lensDrawerOpen, setLensDrawerOpen] = useState(false);
  const [qty, setQty] = useState(1);
  const [contactSelection, setContactSelection] = useState(null);
  const [contactGalleryImages, setContactGalleryImages] = useState(null);
  const onContactSelection = useCallback((selection) => setContactSelection(selection), []);
  const onContactGallery = useCallback((images) => setContactGalleryImages(images), []);

  const productType = resolveProductType(product);
  const isEyeglasses = productType === 'eyeglasses';
  const isSunglasses = productType === 'sunglasses';
  const isContactLens = productType === 'contact-lenses';
  const normalizedLensConfig = useMemo(
    () => normalizeFrameLenses(frameLensConfiguration),
    [frameLensConfiguration]
  );
  const applicableFramePackages = useMemo(
    () =>
      product && (isEyeglasses || isSunglasses)
        ? activeSorted(normalizedLensConfig.packages).filter((pack) =>
            isPackageAllowedForProduct(pack, product)
          )
        : [],
    [isEyeglasses, isSunglasses, normalizedLensConfig.packages, product]
  );
  const showFrameLensSelector =
    isEyeglasses || (isSunglasses && applicableFramePackages.length > 0);
  const lensOptions = useMemo(
    () => (product ? lensOptionsFor(product, showFrameLensSelector, frameLensConfiguration) : []),
    [frameLensConfiguration, product, showFrameLensSelector]
  );
  const needsLensSelection = isEyeglasses && !lens?.packageId && lens?.baseType !== 'frame-only';
  const featuredOffer = useMemo(() => {
    if (!product) return null;
    const productId = String(product._id);
    const categoryId = String(product.category?._id || '');
    const brandId = String(product.brand?._id || '');
    const includes = (items, id) => items?.some((item) => String(item?._id || item) === id);

    return offers.find((offer) =>
      offer.appliesTo === 'all' ||
      (offer.appliesTo === 'products' && includes(offer.products, productId)) ||
      (offer.appliesTo === 'category' && includes(offer.categories, categoryId)) ||
      (offer.appliesTo === 'brand' && includes(offer.brands, brandId))
    );
  }, [offers, product]);

  // Record recently-viewed once the product loads.
  useEffect(() => {
    if (product) {
      dispatch(
        pushRecentlyViewed({
          _id: product._id,
          slug: product.slug,
          name: product.name,
          images: product.images,
          price: product.price,
          mrp: product.mrp,
          discountPercent: product.discountPercent,
          rating: product.rating,
          numReviews: product.numReviews,
          brand: product.brand,
          stock: product.stock,
        })
      );
      setVariantIdx(0);
      setLens(null);
      setPrescription(null);
      setLensDrawerOpen(false);
      setContactSelection(null);
      setContactGalleryImages(null);
      setQty(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?._id]);

  if (isLoading) return <Loader fullscreen label="Loading product…" />;
  if (isError || !product)
    return (
      <div className="container-page py-16">
        <EmptyState
          title="Product not found"
          description="This product may have been removed or is unavailable."
          action={<Button as={Link} to={ROUTES.products}>Browse products</Button>}
        />
      </div>
    );

  const variant = product.variants?.[variantIdx];
  const hasColourVariants = Array.isArray(product.variants) && product.variants.some((item) => (
    item?.color || item?.colorHex || item?.primaryColor || item?.primaryColorHex
  ));
  const selectedColourLabel = variant?.color || [variant?.primaryColor, variant?.secondaryColor].filter(Boolean).join(' / ');
  const galleryImages = contactGalleryImages?.length ? contactGalleryImages : (variant?.images?.length ? variant.images : product.images);
  const activeOption = isContactLens ? contactSelection : lens;
  const unitPrice = product.price + (activeOption?.price || 0);
  const outOfStock = product.stock === 0;

  const buildCartItem = () => ({
    productId: product._id,
    slug: product.slug,
    name: product.name,
    image: galleryImages?.[0],
    price: product.price,
    color: variant?.color,
    variantId: variant?._id,
    lensOption: activeOption || undefined,
    prescription: isContactLens ? contactSelection?.prescription : (lens ? prescription || undefined : undefined),
    quantity: qty,
  });

  const onAddToCart = () => {
    if (needsLensSelection) {
      toast.info('Please select lenses before adding this eyeglass frame to your cart.');
      setLensDrawerOpen(true);
      return;
    }
    if (isContactLens && !contactSelection) {
      toast.info('Please choose a contact lens option before adding it to your cart.');
      return;
    }
    dispatch(addToCart(buildCartItem()));
    dispatch(openCartDrawer());
  };

  const onBuyNow = () => {
    if (needsLensSelection) {
      toast.info('Please select lenses before buying this eyeglass frame.');
      setLensDrawerOpen(true);
      return;
    }
    if (isContactLens && !contactSelection) {
      toast.info('Please choose a contact lens option before buying it.');
      return;
    }
    dispatch(addToCart(buildCartItem()));
    navigate(ROUTES.checkout);
  };

  const onWishlist = () => {
    dispatch(
      toggleWishlist({
        productId: product._id,
        slug: product.slug,
        name: product.name,
        image: product.images?.[0],
        price: product.price,
      })
    );
    toast.success(wishlisted ? 'Removed from wishlist' : 'Added to wishlist');
  };

  const onShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: product.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success('Link copied to clipboard');
      }
    } catch {
      /* user dismissed share sheet */
    }
  };


  const specsTab = (
    <div className="max-w-xl">
      <Spec label="Brand" value={product.brand?.name} />
      <Spec label="Frame shape" value={product.frameShape && titleCase(product.frameShape)} />
      <Spec label="Frame type" value={product.frameType && titleCase(product.frameType)} />
      <Spec label="Frame material" value={product.frameMaterial && titleCase(product.frameMaterial)} />
      <Spec label="Frame size" value={product.frameSize && titleCase(product.frameSize)} />
      <Spec label="Lens type" value={product.lensType && titleCase(product.lensType)} />
      <Spec label="Frame width" value={product.frameWidth && `${product.frameWidth} mm`} />
      <Spec label="Lens width" value={product.lensWidth && `${product.lensWidth} mm`} />
      <Spec label="Bridge" value={product.bridgeSize && `${product.bridgeSize} mm`} />
      <Spec label="Temple" value={product.templeSize && `${product.templeSize} mm`} />
      <Spec label="Warranty" value={product.warrantyMonths ? `${product.warrantyMonths} months` : 'N/A'} />
    </div>
  );

  return (
    <>
      <Helmet>
        <title>{product.name} · Online Chasmewala</title>
        <meta name="description" content={product.description?.slice(0, 155)} />
        <link rel="canonical" href={absoluteUrl(ROUTES.product(product.slug))} />
        <meta property="og:type" content="product" />
        <meta property="og:title" content={product.name} />
        <meta property="og:description" content={product.description?.slice(0, 155)} />
        <meta property="og:url" content={absoluteUrl(ROUTES.product(product.slug))} />
        <meta property="og:image" content={product.images?.[0]} />
        <script type="application/ld+json">
          {JSON.stringify({
            '@context': 'https://schema.org',
            '@type': 'Product',
            name: product.name,
            image: product.images,
            description: product.description,
            brand: { '@type': 'Brand', name: product.brand?.name },
            sku: product.sku,
            offers: {
              '@type': 'Offer',
              price: product.price,
              priceCurrency: 'INR',
              availability: outOfStock ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
            },
            aggregateRating: product.numReviews
              ? { '@type': 'AggregateRating', ratingValue: product.rating, reviewCount: product.numReviews }
              : undefined,
          })}
        </script>
      </Helmet>

      <div className="container-page py-6">
        <Breadcrumb
          className="mb-5"
          items={[
            { label: 'Home', to: ROUTES.home },
            { label: titleCase(product.category?.slug || 'Products'), to: `${ROUTES.products}?category=${product.category?.slug}` },
            { label: product.name },
          ]}
        />

        <div className="grid gap-8 xl:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.75fr)]">
          <ProductGallery
            images={galleryImages}
            alt={product.name}
            rating={product.rating}
            reviewCount={product.numReviews}
          />

          <div className="h-fit rounded-2xl bg-surface p-5 shadow-card xl:sticky xl:top-24 xl:p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                {product.brand?.name && (
                  <Link to={`${ROUTES.products}?brand=${product.brand.slug}`} className="text-sm font-medium uppercase tracking-wide text-brand-600">
                    {product.brand.name}
                  </Link>
                )}
                <h1 className="mt-1 text-h3 text-navy-900">{product.name}</h1>
              </div>
              <div className="flex shrink-0 gap-1">
                <Button variant="ghost" size="icon" onClick={onShare} aria-label="Share product"><FiShare2 /></Button>
                <Button variant="ghost" size="icon" onClick={onWishlist} aria-label="Add to wishlist">
                  <FiHeart className={cn(wishlisted && 'fill-current text-error')} />
                </Button>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="text-sm font-semibold text-navy-700">{Number(product.rating || 0).toFixed(1)}</span>
              <RatingStars value={product.rating} />
              <span className="text-sm text-navy-400">{product.numReviews} reviews</span>
              <span className="text-navy-200">·</span>
              <span className="text-sm text-navy-400">{product.soldCount}+ sold</span>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <span className="text-3xl font-extrabold text-navy-900">{formatPrice(unitPrice)}</span>
              {product.discountPercent > 0 && (
                <>
                  <span className="text-lg text-navy-400 line-through">{formatPrice(product.mrp)}</span>
                  <Badge variant="error">{product.discountPercent}% OFF</Badge>
                </>
              )}
            </div>
            <p className="mt-1 text-xs text-navy-400">Inclusive of all taxes</p>

            {(featuredOffer || product.discountPercent > 0) && (
              <div className="mt-5 overflow-hidden rounded-xl border border-brand-100">
                <div className="flex items-center gap-2 bg-brand-50 px-4 py-2 text-sm font-bold text-navy-800">
                  <FiGift className="h-4 w-4 text-brand-600" /> Limited period offer
                </div>
                <div className="px-4 py-3 text-sm text-navy-600">
                  {featuredOffer ? (
                    <>
                      <p className="font-medium text-navy-800">{featuredOffer.title}</p>
                      <p className="mt-0.5 text-xs">{featuredOffer.subtitle || featuredOffer.badge}</p>
                    </>
                  ) : (
                    <p>Save {formatPrice(Math.max(product.mrp - product.price, 0))} on this frame today.</p>
                  )}
                </div>
              </div>
            )}

            {/* Lens choices are presented in the guided Select lenses drawer. */}
            {false && lensOptions.length > 0 && (
              <div className="mt-6">
                <p className="mb-2 text-sm font-semibold text-navy-900">Product type</p>
                <div className="flex flex-wrap gap-2">
                  {lensOptions.map((opt) => (
                    <button
                      key={opt.type}
                      type="button"
                      onClick={() => {
                        const selected = lens?.baseType === opt.type || lens?.type === opt.type;
                        setLens(selected ? null : opt);
                        setPrescription(null);
                      }}
                      className={cn(
                        'min-w-[132px] rounded-xl border px-3 py-2.5 text-left text-sm transition-colors',
                        lens?.baseType === opt.type || lens?.type === opt.type
                          ? 'border-brand-500 bg-brand-50 text-brand-700'
                          : 'border-navy-200 text-navy-600 hover:border-navy-300'
                      )}
                    >
                      <span className="block font-semibold">{opt.label}</span>
                      <span className="mt-0.5 block text-xs text-navy-400">
                        {opt.subtitle ? `${opt.subtitle}${opt.price > 0 ? ` · Add ${formatPrice(opt.price)}` : ''}` : (opt.price > 0 ? `Add ${formatPrice(opt.price)}` : 'Included with frame')}
                      </span>
                    </button>
                  ))}
                </div>
                {lens && (
                  <Button className="mt-3" variant="secondary" onClick={() => setLensDrawerOpen(true)}>
                    {lens.packageId ? 'Edit lenses' : 'Select lenses'}
                  </Button>
                )}
              </div>
            )}

            {isContactLens && (
              <ContactLensConfigurator
                product={product}
                frameLensConfiguration={frameLensConfiguration}
                onChange={onContactSelection}
                onGalleryImages={onContactGallery}
              />
            )}

            {/* Colors / variants */}
            {!isContactLens && hasColourVariants && (
              <div className="mt-6">
                <p className="mb-2 text-sm font-semibold text-navy-900">
                  Frame color: <span className="font-normal text-navy-500">{selectedColourLabel || 'Selected colour'}</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {product.variants.map((v, i) => (
                    <button
                      key={v._id || v.color || `${v.primaryColor}-${v.secondaryColor}`}
                      type="button"
                      onClick={() => setVariantIdx(i)}
                      aria-label={v.color || [v.primaryColor, v.secondaryColor].filter(Boolean).join(' / ') || 'Colour variant'}
                      aria-pressed={i === variantIdx}
                      title={v.color || [v.primaryColor, v.secondaryColor].filter(Boolean).join(' / ') || 'Colour variant'}
                      className={cn(
                        'h-9 w-9 overflow-hidden rounded-full border-2 transition-transform',
                        i === variantIdx ? 'border-brand-500 ring-2 ring-brand-500/30' : 'border-navy-200'
                      )}
                      style={v.secondaryColorHex
                        ? { background: `linear-gradient(to bottom, ${v.primaryColorHex || v.colorHex || '#ccc'} 0 50%, ${v.secondaryColorHex} 50% 100%)` }
                        : { backgroundColor: v.primaryColorHex || v.colorHex || '#ccc' }}
                    />
                  ))}
                </div>
              </div>
            )}

            {!isContactLens && <div className="mt-6">
              <p className="mb-2 text-sm font-semibold text-navy-900">Frame size</p>
              <div className="flex gap-2">
                {['small', 'medium', 'large'].map((size) => {
                  const available = size === product.frameSize;
                  return (
                    <button
                      key={size}
                      type="button"
                      disabled={!available}
                      title={available ? `${titleCase(size)} fit selected` : `${titleCase(size)} fit unavailable for this frame`}
                      className={cn(
                        'h-9 min-w-10 rounded-full border px-3 text-xs font-semibold uppercase',
                        available ? 'border-brand-500 bg-brand-50 text-brand-700' : 'cursor-not-allowed border-navy-100 text-navy-300'
                      )}
                    >
                      {size.charAt(0)}
                    </button>
                  );
                })}
                <span className="self-center text-xs text-navy-400">{titleCase(product.frameSize)} fit</span>
              </div>
            </div>}

            {showFrameLensSelector && lensOptions.length > 0 && (
              <div className="mt-6 border-t border-navy-100 pt-5">
                {lens && (isSunglasses || !needsLensSelection) && (
                  <p className="mb-3 text-sm text-navy-600">
                    Selected: <span className="font-semibold text-navy-900">{lens.label}</span>
                  </p>
                )}
                <Button fullWidth size="lg" className="rounded-xl bg-navy-900 text-white hover:bg-navy-800" onClick={() => setLensDrawerOpen(true)}>
                  {lens ? 'Edit Lenses' : 'Select Lenses'}
                </Button>
                {needsLensSelection && <p className="mt-2 text-center text-xs text-navy-500">Select a lens option to enable Add to Cart and Buy Now.</p>}
              </div>
            )}

            {/* Quantity + actions */}
            <div className="mt-6 flex items-center gap-4">
              <div className="inline-flex items-center rounded-xl border border-navy-200">
                <button type="button" aria-label="Decrease quantity" onClick={() => setQty((q) => Math.max(1, q - 1))} className="flex h-11 w-11 items-center justify-center text-navy-600 hover:bg-navy-100">
                  <FiMinus />
                </button>
                <span className="w-10 text-center font-semibold">{qty}</span>
                <button type="button" aria-label="Increase quantity" onClick={() => setQty((q) => q + 1)} className="flex h-11 w-11 items-center justify-center text-navy-600 hover:bg-navy-100">
                  <FiPlus />
                </button>
              </div>
              {!outOfStock && product.stock <= (product.lowStockThreshold || 5) && (
                <span className="text-sm font-medium text-warning-dark">Only {product.stock} left!</span>
              )}
              {outOfStock && <Badge variant="neutral">Out of stock</Badge>}
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <Button size="lg" onClick={onAddToCart} disabled={outOfStock || needsLensSelection} leftIcon={<FiShoppingBag />} className="flex-1">
                Add to Cart
              </Button>
              <Button size="lg" variant="secondary" onClick={onBuyNow} disabled={outOfStock || needsLensSelection} leftIcon={<FiZap />} className="flex-1">
                Buy Now
              </Button>
            </div>

            {/* Delivery assurances remain beneath purchase controls; description is last. */}
            <div className="mt-6">
              <PincodeChecker returnDays={product.returnDays} />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs text-navy-500">
              <div className="rounded-xl bg-surface-muted p-3">
                <FiTruck className="mx-auto mb-1 h-5 w-5 text-brand-500" /> {product.shippingMessage || 'Free shipping'}
              </div>
              <div className="rounded-xl bg-surface-muted p-3">
                <FiRefreshCw className="mx-auto mb-1 h-5 w-5 text-brand-500" /> {product.returnMessage || `${product.returnDays}-day returns`}
              </div>
              <div className="rounded-xl bg-surface-muted p-3">
                <FiShield className="mx-auto mb-1 h-5 w-5 text-brand-500" /> {product.warrantyMessage || `${product.warrantyMonths}mo warranty`}
              </div>
            </div>

            <p className="mt-6 text-sm leading-relaxed text-navy-600">{product.description}</p>

          </div>
        </div>

        {/* Details tabs */}
        <div className="mt-14">
          <Tabs
            items={[
              {
                key: 'description',
                label: 'Description',
                content: (
                  <div className="max-w-2xl space-y-4 text-sm leading-relaxed text-navy-600">
                    <p>{product.description}</p>
                    {product.highlights?.length > 0 && (
                      <ul className="space-y-2">
                        {product.highlights.map((h) => (
                          <li key={h} className="flex items-center gap-2">
                            <FiCheck className="h-4 w-4 text-success" /> {h}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ),
              },
              { key: 'specs', label: 'Specifications', content: specsTab },
              { key: 'reviews', label: `Reviews (${product.numReviews})`, content: <ReviewsSection slug={product.slug} /> },
            ]}
          />
        </div>
      </div>

      {related?.length > 0 && <ProductCarousel title="You may also like" eyebrow="Similar products" products={related} />}
      {recentlyViewed.filter((p) => p._id !== product._id).length > 0 && (
        <ProductCarousel title="Recently viewed" products={recentlyViewed.filter((p) => p._id !== product._id)} />
      )}

      <LensSelectionDrawer
        open={lensDrawerOpen}
        onClose={() => setLensDrawerOpen(false)}
        configuration={frameLensConfiguration}
        productType={productType || 'eyeglasses'}
        product={product}
        availableLensPackages={product.availableLensPackages}
        framePrice={product.price}
        frameMrp={product.mrp}
        frameName={product.name}
        frameImage={galleryImages?.[0] || product.images?.[0]}
        frameColor={selectedColourLabel}
        frameSize={product.frameSize}
        frameShape={product.frameShape}
        selectedPrescription={prescription}
        selectedOption={lens}
        onComplete={({ lensOption, prescription: selectedPrescription }) => {
          setLens(lensOption);
          setPrescription(selectedPrescription || null);
        }}
      />

      {/* Sticky add-to-cart (mobile) */}
      <div className="sticky bottom-0 z-30 border-t border-navy-100 bg-surface/95 p-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <p className="text-lg font-bold text-navy-900">{formatPrice(unitPrice)}</p>
            {product.discountPercent > 0 && (
              <p className="text-xs text-navy-400 line-through">{formatPrice(product.mrp)}</p>
            )}
          </div>
          <Button onClick={onAddToCart} disabled={outOfStock || needsLensSelection} leftIcon={<FiShoppingBag />} className="flex-1">
            Add to Cart
          </Button>
        </div>
      </div>
    </>
  );
}
