import { StrictMode } from 'react';
import { render, screen } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { describe, it, expect, vi } from 'vitest';

// Stub the API layer so App bootstrap doesn't hit the network during the test.
vi.mock('@/services/api', () => ({
  api: { post: vi.fn(() => Promise.reject(new Error('no network'))), get: vi.fn() },
  setAccessToken: vi.fn(),
  getAccessToken: vi.fn(),
  setAuthClearedHandler: vi.fn(),
  normalizeError: (e) => ({ message: e.message }),
}));

import App from './App';
import { api } from '@/services/api';

describe('App', () => {
  it('renders the routed home page with brand and image-only catalog banner', async () => {
    render(
      <StrictMode>
        <HelmetProvider>
          <App />
        </HelmetProvider>
      </StrictMode>
    );
    expect(api.post.mock.calls.filter(([url]) => url === '/auth/refresh')).toHaveLength(1);
    // Home is lazy-loaded; allow extra time for the chunk to resolve in CI.
    expect(await screen.findByRole('region', { name: 'Featured banners' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByText(/Online Chasmewala/i).length).toBeGreaterThan(0);
  });
});
