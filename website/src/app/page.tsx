import { publicMetadata } from "@/lib/seo";
import { AstrologerRecruitmentSection } from '@/features/home/AstrologerRecruitmentSection';
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicHomepageAllowed } from "@/features/home/public-launch";
import { HomeCompletionSections, HomeGuidanceSections } from "@/features/home/HomeCompletionSections";

export const dynamic = 'force-dynamic';

import { FeaturedAstrologersSection } from "@/features/home/FeaturedAstrologersSection";
import { CinematicHome } from "@/features/home/CinematicHome";
import { StoryCarousel } from "@/features/home/StoryCarousel";
import { HomeEditorialFeeds } from "@/features/home/HomeEditorialFeeds";
import { HeroSection } from "@/features/home/HeroSection";
import { HoroscopeSubscriptionSection } from "@/features/home/HoroscopeSubscriptionSection";
import { KundliPromoSection } from "@/features/home/KundliPromoSection";
import { ServicesSection } from "@/features/home/ServicesSection";
import { StatsSection } from "@/features/home/StatsSection";

export const metadata: Metadata = publicMetadata('/', 'Online Astrology Consultation', 'Explore authorized Kundli reports, horoscope readings and Vedic astrology consultations.');

export default function HomePage() {
  if (!publicHomepageAllowed()) notFound();
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            "@context": "https://schema.org",
            "@graph": [{ "@type": "WebSite", "@id": "https://astrosoulpath.com/#website", name: "Astro Soul Path", url: "https://astrosoulpath.com", publisher: { "@id": "https://astrosoulpath.com/#organization" } }, { "@type": "Organization", "@id": "https://astrosoulpath.com/#organization",
            name: "Astro Soul Path",
            url: "https://astrosoulpath.com",
            logo: "https://astrosoulpath.com/logo.png",
            sameAs: [], }],
          }),
        }}
      />

      <CinematicHome>
      <HeroSection />
      <StoryCarousel />

      <StatsSection />



      <FeaturedAstrologersSection />
      <AstrologerRecruitmentSection />

      <ServicesSection />

      <KundliPromoSection />

      <HoroscopeSubscriptionSection />
      <HomeGuidanceSections />
      <HomeEditorialFeeds />
      <HomeCompletionSections />
      </CinematicHome>
    </>
  );
}
