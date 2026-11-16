import { Link } from 'react-router-dom';
import eyeglassesImage from '@/assets/hero/trending-eyeglasses.jpg';
import sunglassesImage from '@/assets/hero/trending-sunglasses.jpg';
import { SectionHeading } from '@/components/common/SectionHeading';
import { ROUTES } from '@/constants/routes';
import { useGetHomeCategoryImagesQuery } from '@/features/settings/settingsApi';

const STYLES = [
  { label: 'Wayfarer', key: 'wayfarer', fallbackImage: sunglassesImage, to: `${ROUTES.products}?frameShape=wayfarer`, position: 'object-[42%_center]' },
  { label: 'Round', key: 'round', fallbackImage: eyeglassesImage, to: `${ROUTES.products}?frameShape=round`, position: 'object-[60%_center]' },
  { label: 'Rectangle', key: 'rectangle', fallbackImage: eyeglassesImage, to: `${ROUTES.products}?frameShape=rectangle`, position: 'object-[72%_center]' },
  { label: 'Cat-eye', key: 'catEye', fallbackImage: sunglassesImage, to: `${ROUTES.products}?frameShape=cat-eye`, position: 'object-[72%_center]' },
];

/** Editorial frame-shape collection links for the home page. */
export function ShopByFaceShape() {
  const { data: categoryImages } = useGetHomeCategoryImagesQuery();

  return (
    <section className="container-page py-14 sm:py-20">
      <SectionHeading
        eyebrow="Explore our collections"
        title="Shop by style"
        action={{ label: 'View all collections', to: ROUTES.products }}
        className="mb-7"
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {STYLES.map((style) => {
          const customImage = categoryImages?.styles?.[style.key];
          const image = customImage || style.fallbackImage;
          const position = customImage ? 'object-center' : style.position;

          return (
            <Link
              key={style.label}
              to={style.to}
              className="group overflow-hidden rounded-2xl border border-navy-100 bg-surface shadow-soft transition-all duration-300 hover:-translate-y-1 hover:border-brand-200 hover:shadow-card"
            >
              <div className="aspect-[1.35] overflow-hidden bg-surface-subtle">
                <img
                  src={image}
                  alt={`${style.label} frame styles`}
                  loading="lazy"
                  className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 ${position}`}
                />
              </div>
              <div className="p-4">
                <p className="text-sm font-bold uppercase tracking-wide text-navy-900">{style.label}</p>
                <p className="mt-1 text-xs text-navy-400">Frames</p>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export default ShopByFaceShape;
