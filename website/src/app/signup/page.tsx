import { PublicAuthBoundary } from "@/features/auth/PublicAuthBoundary";
import { AstrologerEmailSignup } from "@/features/auth/AstrologerEmailSignup";

export default function SignupPage() {
  return <PublicAuthBoundary portal="customer"><AstrologerEmailSignup portal="customer" /></PublicAuthBoundary>;
}