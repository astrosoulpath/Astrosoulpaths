import { PublicAuthBoundary } from "@/features/auth/PublicAuthBoundary";
import {AstrologerEmailSignup} from '@/features/auth/AstrologerEmailSignup';
export default function Page(){return <PublicAuthBoundary portal="astrologer"><AstrologerEmailSignup/></PublicAuthBoundary>;}
