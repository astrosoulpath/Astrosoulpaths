import Link from "next/link";
import type { Metadata } from "next";
import InfoPage from "@/features/legal/InfoPage";

export const metadata: Metadata = {
  title: "Shipping Information | Astro Soul Path",
  description: "Shipping policy availability and contact information.",
  alternates: { canonical: "/shipping-policy" },
  robots: { index: false, follow: false },
};

export default function ShippingPolicyPage() {
  return <InfoPage badge="Information" title="Shipping Information" description="Shipping terms require company approval.">
    <p className="leading-7 text-slate-700">Delivery regions, charges, dispatch times, returns and responsibility for physical products must be confirmed in the approved shipping policy. No delivery estimate or shipping charge is stated on this page.</p>
    <p className="mt-6 leading-7 text-slate-700">For an enquiry, use our <Link href="/contact" className="underline">contact page</Link>. Review the applicable approved product and order terms before placing an order.</p>
  </InfoPage>;
}
