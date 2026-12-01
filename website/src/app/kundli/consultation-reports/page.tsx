import type { Metadata } from "next";
import Link from "next/link";
import CustomerKundliReports from "@/features/kundli/CustomerKundliReports";

export const metadata: Metadata = {
  title: "Consultation Reports | Astro Soul Path",
  robots: { index: false, follow: false },
};

export default function ConsultationReportsPage() {
  return <main className="mx-auto max-w-6xl bg-[#FAF7F0] px-6 py-12 text-[#0B1026]">
    <h1 className="text-3xl font-semibold">Consultation reports</h1>
    <p className="my-4">Guidance recorded by your astrologer is separate from your personal birth chart, planetary calculations and Dasha results.</p>
    <Link className="font-semibold underline" href="/kundli">Back to My Kundli</Link>
    <CustomerKundliReports />
  </main>;
}
