import { notFound } from "next/navigation";
import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// Retired diagnostic: never expose provider session/error probes publicly.
export default function RetiredProviderDiagnostic() {
  notFound();
}
