import { sessionCandidate, verifyNavigationSession } from '@/features/auth/public-auth';
import { verifyCustomerSession } from '@/features/auth/customer-session';
import { formatStoredMoney } from "@/lib/currency-display";
export type Portal = 'customer' | 'seller';
export type Product = { id: string; name: string; shortDescription?: string; description?: string; currency?: string; sellingPrice?: string | number; displaySellingPrice?: string; displayCurrency?: string; stock?: number; status?: string; images?: {url?: string; imageUrl?: string;isPrimary?:boolean;altText?:string}[] };
export type ApiResult<T> = { success: boolean; data: T; pagination?: { hasMore?: boolean } };

export function marketplaceBase(value = process.env.NEXT_PUBLIC_API_BASE_URL): string {
  if (!value) throw new Error('Marketplace API is not configured.');
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) throw new Error('Unsafe marketplace API configuration.');
  return value.replace(/\/+$/, '');
}
function selected(portal: Portal) {
  const candidate=sessionCandidate(portal==='seller'?'/astrologer/dashboard':'/dashboard');
  return candidate?.portal===(portal==='seller'?'astrologer':'customer')?candidate:null;
}
/** Account-switch fenced; no Admin-token fallback or automatic mutation retry. */
export async function marketplaceRequest<T>(path: string, portal?: Portal, init: RequestInit = {}): Promise<ApiResult<T>> {
  if (!/^\/marketplace(?:\/|$)/.test(path) || path.includes('..') || path.includes('\\') || /[\r\n]/.test(path)) throw new Error('Invalid marketplace destination.');
  const base = marketplaceBase();
  const destination = new URL(base + path);
  if (destination.hash || !destination.pathname.startsWith(new URL(base).pathname.replace(/\/$/, '') + '/marketplace')) throw new Error('Invalid marketplace destination.');
  const signal=init.signal??AbortSignal.timeout(15000);
  if(portal){
    if(!selected(portal))throw new Error(`Sign in with your ${portal==='seller'?'Astrologer':'Customer'} account first.`);
    const verified=portal==='customer'?await verifyCustomerSession(signal):await verifyNavigationSession('/astrologer/dashboard',signal);
    if(!verified||verified.portal!==(portal==='seller'?'astrologer':'customer')||verified.role!==(portal==='seller'?'ASTROLOGER':'CUSTOMER'))throw new Error('This session is not authorized for the requested marketplace account.');
  }
  const owner=portal?selected(portal):null;
  const token=owner?.token;
  if(portal&&!token)throw new Error('Sign in with your Customer or Astrologer account again.');
  const headers = new Headers(init.headers);
  headers.delete('Authorization');
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) headers.set('Content-Type', 'application/json');
  const response = await fetch(destination.toString(), {...init, headers, cache: 'no-store', credentials: 'omit', signal});
  const result = await response.json().catch(() => null);
  if (portal && selected(portal)?.snapshot!==owner?.snapshot) throw new Error('Account changed. Reload this screen.');
  if (response.status === 401) {if(portal==='customer'&&typeof window!=='undefined')window.dispatchEvent(new Event('asp-customer-session-expired'));throw new Error('Session expired. Sign in again.');}
  if (response.status === 403) throw new Error('This account is not authorized for this marketplace action.');
  if (!response.ok || result?.success !== true) throw new Error('Marketplace request failed. Refresh to verify its status before retrying a change.');
  return result;
}
export function marketplaceMoney(value: unknown, currency: string | undefined) {
  const result = formatStoredMoney(value,currency,currency==='INR'?'IN':currency==='USD'?'US':undefined,'symbol');
  return result==='Unavailable'?'Price unavailable':result;
}
