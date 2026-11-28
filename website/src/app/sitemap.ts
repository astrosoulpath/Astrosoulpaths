import { SIGNS } from '@/features/horoscope/horoscope-api';
import type { MetadataRoute } from 'next';
import { SITE_URL, PUBLIC_PAGES, indexingApproved } from '@/lib/seo';
export const dynamic = 'force-dynamic';
export default function sitemap(): MetadataRoute.Sitemap {
  // No customer data, authenticated API discovery, fake modification dates or unapproved preview URLs.
  return indexingApproved() ? [...Object.keys(PUBLIC_PAGES), ...SIGNS.map(([sign]) => `/horoscope/${sign}`)].map(path => ({ url: `${SITE_URL}${path === '/' ? '' : path}` })) : [];
}
