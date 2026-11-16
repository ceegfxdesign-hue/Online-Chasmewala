import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ShopByFaceShape } from './ShopByFaceShape';

const mocks = vi.hoisted(() => ({ categoryImages: {} }));
vi.mock('@/features/settings/settingsApi', () => ({
  useGetHomeCategoryImagesQuery: () => ({ data: mocks.categoryImages }),
}));

function renderShopByFaceShape(categoryImages = {}) {
  mocks.categoryImages = categoryImages;
  return render(
    <MemoryRouter>
      <ShopByFaceShape />
    </MemoryRouter>
  );
}

describe('ShopByFaceShape', () => {
  it('renders default fallback images when no custom style images exist in settings', () => {
    renderShopByFaceShape({});
    expect(screen.getByText('Shop by style')).toBeInTheDocument();
    expect(screen.getByAltText('Wayfarer frame styles')).toBeInTheDocument();
    expect(screen.getByAltText('Round frame styles')).toBeInTheDocument();
    expect(screen.getByAltText('Rectangle frame styles')).toBeInTheDocument();
    expect(screen.getByAltText('Cat-eye frame styles')).toBeInTheDocument();
  });

  it('renders custom style images configured in admin settings', () => {
    renderShopByFaceShape({
      styles: {
        wayfarer: 'https://cdn.example.com/custom-wayfarer.jpg',
        round: 'https://cdn.example.com/custom-round.jpg',
        rectangle: 'https://cdn.example.com/custom-rectangle.jpg',
        catEye: 'https://cdn.example.com/custom-cat-eye.jpg',
      },
    });
    expect(screen.getByAltText('Wayfarer frame styles')).toHaveAttribute('src', 'https://cdn.example.com/custom-wayfarer.jpg');
    expect(screen.getByAltText('Round frame styles')).toHaveAttribute('src', 'https://cdn.example.com/custom-round.jpg');
    expect(screen.getByAltText('Rectangle frame styles')).toHaveAttribute('src', 'https://cdn.example.com/custom-rectangle.jpg');
    expect(screen.getByAltText('Cat-eye frame styles')).toHaveAttribute('src', 'https://cdn.example.com/custom-cat-eye.jpg');
  });
});
