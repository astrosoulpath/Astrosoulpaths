import { publicMetadata } from "@/lib/seo";
import type { Metadata } from 'next';
import ContactSupport from '@/features/support/ContactSupport';
export const metadata: Metadata = publicMetadata("/contact", "Contact Us", "Contact Astro Soul Path for account and service support.");
export default function ContactPage() {return <ContactSupport/>;}
