import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { Geist_Mono } from "next/font/google";

import Footer from "@/components/layouts/Footer";
import Navbar from "@/components/layouts/Navbar";
import FreeChatWelcomeModal from "@/components/auth/FreeChatWelcomeModal";
import { PublicChrome } from "@/components/layouts/PublicChrome";

import "./globals.css";
import { AppProviders } from "./providers";

const inter = localFont({
  src: "../assets/fonts/inter-100-900.woff2",
  weight: "100 900",
  variable: "--font-inter",
  display: "swap",
  fallback: ["Arial", "Nirmala UI", "Noto Sans"],
});
const editorial = localFont({
  src: [
    { path: "../assets/fonts/cormorant-400.woff2", weight: "400" },
    { path: "../assets/fonts/cormorant-500.woff2", weight: "500" },
    { path: "../assets/fonts/cormorant-600.woff2", weight: "600" },
    { path: "../assets/fonts/cormorant-700.woff2", weight: "700" },
  ],
  variable: "--font-editorial",
  display: "swap",
  fallback: ["Georgia", "Nirmala UI", "Noto Serif"],
  adjustFontFallback: "Times New Roman",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://astrosoulpath.com"),

  title: {
    default: "Astro Soul Path",

    template: "%s | Astro Soul Path",
  },

  description:
    "Consult verified astrologers online for Kundli, Horoscope, Tarot, Numerology, Marriage Matching, Chat and Audio Consultation.",

  applicationName: "Astro Soul Path",

  keywords: [
    "Astrology",
    "Online Astrology",
    "Kundli",
    "Horoscope",
    "Vedic Astrology",
    "Tarot",
    "Numerology",
    "Marriage Matching",
    "Palm Reading",
    "Astro Soul Path",
  ],

  authors: [
    {
      name: "Astro Soul Path",
    },
  ],

  creator: "Astro Soul Path",

  publisher: "Astro Soul Path",



  robots: {
    index: false,
    follow: true,

    googleBot: {
      index: false,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },

  openGraph: {
    type: "website",

    locale: "en_IN",

    siteName: "Astro Soul Path",

    title: "Astro Soul Path",

    description:
      "Connect with verified astrologers for live astrology consultation.",

    url: "https://astrosoulpath.com",

    images: [
      {
        url: "/logo.png",
        width: 512,
        height: 512,
        alt: "Astro Soul Path",
      },
    ],
  },

  twitter: {
    card: "summary_large_image",

    title: "Astro Soul Path",

    description: "Professional astrology consultation platform.",

    images: ["/logo.png"],
  },

  icons: {
    icon: "/favicon.ico",

    shortcut: "/favicon.ico",

    apple: "/apple-touch-icon.png",
  },

  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  width: "device-width",

  initialScale: 1,

  themeColor: "#0B1026",
};

type RootLayoutProps = Readonly<{
  children: React.ReactNode;
}>;

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${editorial.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="flex min-h-full flex-col bg-white text-[#0B1026]">
        <a className="asp-skip-link" href="#main-content">Skip to content</a>
        <AppProviders>
          <PublicChrome kind="promotion"><FreeChatWelcomeModal /></PublicChrome>
          <PublicChrome kind="navigation"><Navbar /></PublicChrome>

          <div id="main-content" tabIndex={-1} className="flex-1">{children}</div>

          <PublicChrome kind="footer"><Footer /></PublicChrome>
        </AppProviders>
      </body>
    </html>
  );
}
