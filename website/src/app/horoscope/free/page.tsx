import { publicMetadata } from "@/lib/seo";
import type { Metadata } from 'next';
import { FreeHoroscope, HoroscopeShell } from '@/features/horoscope/HoroscopeExperience';
export const metadata: Metadata = publicMetadata("/horoscope/free", "Free Rashi Horoscope", "General Vedic Moon-sign readings from the Astro Soul Path calculation engine.");
export default function Page() { return <HoroscopeShell title="Your Rashi reading" description="General guidance based on Vedic transits. Choose a sign and period to request an authentic backend reading."><FreeHoroscope/></HoroscopeShell>; }
