import type { MetadataRoute } from 'next';
import { SITE_URL, indexingApproved } from '@/lib/seo';
export const dynamic = 'force-dynamic';
export default function robots(): MetadataRoute.Robots {
  // Private pages remain crawlable so crawlers can see noindex. Authentication is the security boundary.
  return { rules: { userAgent: '*', allow: '/', disallow: '/api/' }, ...(indexingApproved() ? { sitemap: `${SITE_URL}/sitemap.xml` } : {}) };
}
