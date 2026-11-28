import type { Metadata } from 'next';
export const SITE_URL = 'https://astrosoulpath.com';
export const PRIVATE_PREFIXES = ['admin','api','astrologer','dashboard','wallet','consultations','chat','kundli','remedies','notifications','profile','login','signup','verify-otp','forgot-password','reset-password','account','subscriptions','supabase-test','horoscope/personalized','horoscope/subscription','marketplace/customer','marketplace/seller'];
export const PUBLIC_PAGES = {
  '/': ['Online Astrology Consultation', 'Explore Vedic astrology and authorized consultations with Astro Soul Path.'],
  '/about': ['About Us', 'Discover the mission and vision of Astro Soul Path.'],
  '/contact': ['Contact Us', 'Contact Astro Soul Path for account and service support.'],
  '/services/kundli-reports': ['Kundli Reports', 'Explore authorized Vedic Kundli reports and consultation guidance.'],
  '/services/multiple-languages': ['Language Support', 'Explore language support for astrology consultations.'],
  '/services/secure-payments': ['Secure Payments', 'Learn about payment security on Astro Soul Path.'],
  '/services/vedic-guidance': ['Vedic Guidance', 'Explore Vedic astrology guidance and consultation services.'],
  '/astrologers': ['Astrologers', 'Browse public astrologer profiles and consultation specialties.'],
  '/blog': ['Astrology Articles', 'Read published astrology articles from Astro Soul Path.'],
  '/videos': ['Astrology Videos', 'Explore published astrology videos.'],
  '/horoscope': ['Horoscope', 'Explore horoscope information and available readings.'],
  '/horoscope/free': ['Free Horoscope', 'Explore free zodiac horoscope readings.'],
  '/privacy-policy': ['Privacy Policy', 'Read the Astro Soul Path privacy policy.'],
  '/refund-policy': ['Refund Policy', 'Read the Astro Soul Path refund policy.'],
  '/terms': ['Terms and Conditions', 'Read the terms for using Astro Soul Path.'],
} as const;
export function indexingApproved() { return process.env.PUBLIC_WEBSITE_LAUNCH_APPROVED === 'true'; }
export function publicMetadata(path: string, title: string, description: string): Metadata {
  const url = new URL(path, SITE_URL).toString();
  return { title: { absolute: `${title} | Astro Soul Path` }, description,
    alternates: { canonical: url }, robots: { index: indexingApproved(), follow: true },
    openGraph: { type: 'website', title, description, url, siteName: 'Astro Soul Path', images: [{url: '/logo.png', width:512, height:512}] },
    twitter: {card:'summary', title, description, images:['/logo.png']} };
}
export const PRIVATE_ROBOTS = 'noindex, nofollow, noarchive, nosnippet';
