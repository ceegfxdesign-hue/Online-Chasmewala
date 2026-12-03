/** Image-only homepage banner carousel with optional full-banner destinations. */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { FiChevronLeft, FiChevronRight } from 'react-icons/fi';
import sunglassesImage from '@/assets/hero/trending-sunglasses.jpg';
import contactLensesImage from '@/assets/hero/trending-contact-lenses.jpg';
import { useGetHeroBannersQuery } from '@/features/banners/bannerApi';
import { ROUTES } from '@/constants/routes';
import { loadState, saveState } from '@/lib/storage';

const HERO_BANNERS_CACHE_KEY = 'heroBanners';

const DEFAULT_HERO_IMAGE = 'https://cdn.corenexis.com/f/p00h3SpMz2d.png';
const DEFAULT_HERO_MOBILE_IMAGE = 'https://cdn.corenexis.com/f/PhjRPjtsdfC.png';

const FALLBACK_SLIDES = [
  {
    id: 'hero-banner-default',
    label: 'Complete Eyewear Collection',
    image: DEFAULT_HERO_IMAGE,
    mobileImage: DEFAULT_HERO_MOBILE_IMAGE,
    imageAlt: 'Online Chasmewala Complete Eyewear Collection - 25% Off',
    destination: { type: 'internal', value: `${ROUTES.products}?category=eyeglasses` },
  },
  {
    id: 'sunglasses',
    label: 'Sunglasses',
    image: sunglassesImage,
    mobileImage: '',
    imageAlt: 'Black sunglasses with teal studio lighting',
    destination: { type: 'internal', value: `${ROUTES.products}?category=sunglasses` },
  },
  {
    id: 'contact-lenses',
    label: 'Contact lenses',
    image: contactLensesImage,
    mobileImage: '',
    imageAlt: 'Soft contact lenses with aqua highlights on a white surface',
    destination: { type: 'internal', value: `${ROUTES.products}?category=contact-lenses` },
  },
];

const HERO_IMAGE_PRIORITY = { fetchpriority: 'high' };

const getSafeDestination = (value) => {
  const destination = typeof value === 'string' ? value.trim() : '';
  if (!destination) return null;
  if (destination.startsWith('/') && !destination.startsWith('//')) return { type: 'internal', value: destination };
  try {
    const url = new URL(destination);
    if (url.protocol === 'https:' || url.protocol === 'http:') return { type: 'external', value: url.href };
  } catch { /* Invalid links are treated as non-clickable banners. */ }
  return null;
};

const toHeroSlide = (banner, index) => ({
  id: banner._id || `hero-banner-${index}`,
  label: banner.title?.trim() || `Banner ${index + 1}`,
  image: banner.image,
  mobileImage: banner.mobileImage || '',
  imageAlt: banner.title?.trim() || 'Online Chasmewala featured eyewear',
  destination: getSafeDestination(banner.ctaLink),
});

function BannerImage({ slide }) {
  const image = (
    <picture className="block w-full">
      {slide.mobileImage && <source media="(max-width: 639px)" srcSet={slide.mobileImage} />}
      <img
        src={slide.image}
        alt={slide.imageAlt}
        {...HERO_IMAGE_PRIORITY}
        className="catalog-hero-image block h-auto w-full"
      />
    </picture>
  );
  if (!slide.destination) return image;
  const className = 'block w-full focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-brand-500';
  const ariaLabel = `Open banner destination: ${slide.label}`;
  return slide.destination.type === 'internal'
    ? <Link to={slide.destination.value} aria-label={ariaLabel} className={className}>{image}</Link>
    : <a href={slide.destination.value} target="_blank" rel="noopener noreferrer" aria-label={ariaLabel} className={className}>{image}</a>;
}

/** Auto-advancing image-only catalog banners. */
export function TrendingCatalogHero() {
  const { data: banners, isError } = useGetHeroBannersQuery();
  const [cachedBanners, setCachedBanners] = useState(() => loadState(HERO_BANNERS_CACHE_KEY, null));
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (Array.isArray(banners)) {
      setCachedBanners(banners);
      saveState(HERO_BANNERS_CACHE_KEY, banners);
    }
  }, [banners]);

  const displayBanners = banners !== undefined ? banners : cachedBanners;

  const slides = useMemo(() => {
    if (Array.isArray(displayBanners)) {
      const activeBanners = displayBanners.filter((banner) => banner?.image);
      return activeBanners.length ? activeBanners.map(toHeroSlide) : FALLBACK_SLIDES;
    }
    if (isError) {
      return FALLBACK_SLIDES;
    }
    // Network query still in flight with no cache: return empty to render skeleton instead of flashing fallback
    return [];
  }, [displayBanners, isError]);

  const safeActiveIndex = activeIndex < slides.length ? activeIndex : 0;
  const activeSlide = slides[safeActiveIndex];

  useEffect(() => setActiveIndex((index) => (index < slides.length ? index : 0)), [slides.length]);
  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || slides.length < 2) return undefined;
    const timer = window.setTimeout(() => setActiveIndex((index) => (index + 1) % slides.length), 5000);
    return () => window.clearTimeout(timer);
  }, [safeActiveIndex, slides.length]);

  return (
    <section aria-label="Featured banners" className="catalog-hero relative w-full overflow-hidden bg-surface">
      {activeSlide ? (
        <>
          <BannerImage key={activeSlide.id} slide={activeSlide} />
          {slides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous banner"
                onClick={() => setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length)}
                className="absolute left-2 top-1/2 z-20 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-navy-900/40 text-white backdrop-blur-sm transition-all hover:bg-navy-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:left-5 sm:h-10 sm:w-10"
              >
                <FiChevronLeft className="h-4 w-4 sm:h-6 sm:w-6" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Next banner"
                onClick={() => setActiveIndex((prev) => (prev + 1) % slides.length)}
                className="absolute right-2 top-1/2 z-20 -translate-y-1/2 flex h-8 w-8 items-center justify-center rounded-full bg-navy-900/40 text-white backdrop-blur-sm transition-all hover:bg-navy-900/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 sm:right-5 sm:h-10 sm:w-10"
              >
                <FiChevronRight className="h-4 w-4 sm:h-6 sm:w-6" aria-hidden="true" />
              </button>
              <div
                role="tablist"
                aria-label="Choose a featured banner"
                className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-navy-900/40 px-2.5 py-1 backdrop-blur-sm sm:bottom-4 sm:gap-2 sm:px-3 sm:py-1.5"
              >
                {slides.map((slide, index) => {
                  const isActive = index === safeActiveIndex;
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`Show banner ${index + 1}: ${slide.label}`}
                      onClick={() => setActiveIndex(index)}
                      className={`rounded-full transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 ${
                        isActive
                          ? 'h-2 w-5 bg-white sm:h-2.5 sm:w-6'
                          : 'h-2 w-2 bg-white/50 hover:bg-white/80 sm:h-2.5 sm:w-2.5'
                      }`}
                    />
                  );
                })}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="aspect-[9/16] w-full animate-pulse bg-navy-100/50 sm:aspect-[3/1]" />
      )}
    </section>
  );
}

export default TrendingCatalogHero;
