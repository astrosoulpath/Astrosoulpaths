import { PublicAuthBoundary } from "@/features/auth/PublicAuthBoundary";
import { AstrologerLoginForm } from "@/features/auth/AstrologerLoginForm";


export default function AstrologerLoginPage(){

  return (
    <PublicAuthBoundary portal="astrologer"><AstrologerLoginForm /></PublicAuthBoundary>
  );

}