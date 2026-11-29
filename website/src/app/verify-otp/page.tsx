import Link from "next/link";
import { websitePhoneAuthEnabled } from "@/features/auth/website-auth-policy";

/** Firebase challenges stay in the originating form, never in browser storage. */
export default function VerifyOtpPage() {
  if (!websitePhoneAuthEnabled) return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-bold">Sign in with Google or email</h1><p>Phone sign-in is unavailable in this website release.</p><Link href="/login">Customer Login</Link> · <Link href="/astrologer/login">Astrologer Login</Link></main>;
  return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-bold">Complete phone sign-in</h1><p>Return to the sign-in form to securely request and verify your code. Previous verification requests cannot be restored on this page.</p><Link href="/login">Customer Login</Link> · <Link href="/astrologer/login">Astrologer Login</Link></main>;
}
