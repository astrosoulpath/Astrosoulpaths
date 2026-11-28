import { publicMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import AboutPage from "@/features/about/AboutPage";
export const metadata: Metadata = publicMetadata("/about", "About Us", "Discover the mission and vision of Astro Soul Path.");
export default AboutPage;
