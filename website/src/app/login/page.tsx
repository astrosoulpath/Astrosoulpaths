import { PublicAuthBoundary } from "@/features/auth/PublicAuthBoundary";
import { safeCustomerRedirect } from "@/features/auth/public-auth";
import { LoginForm } from "@/features/auth/LoginForm";

type LoginPageProps = {
  searchParams: Promise<{
    redirect?: string;
    method?: string;
  }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { redirect, method } = await searchParams;

  return <PublicAuthBoundary portal="customer"><LoginForm redirectTo={safeCustomerRedirect(redirect)} initialMethod={method === "email" ? "email" : "phone"} /></PublicAuthBoundary>;
}
