import type { NavigationSession, Portal } from './public-auth';

/** Never derives authorization from a client cookie, name or claimed role. */
export function authenticatedEntryDestination(session: NavigationSession | null, portal: Portal): string | null {
  if (!session || session.portal !== portal || !session.id) return null;
  if (portal === 'customer') return session.role === 'CUSTOMER' ? '/dashboard' : null;
  if (!['ASTROLOGER', 'ASTROLOGER_APPLICANT'].includes(session.role)) return null;
  if (session.nextStep === 'OPEN_ASTROLOGER_DASHBOARD' && session.role === 'ASTROLOGER') return '/astrologer/dashboard';
  if (session.nextStep === 'WAIT_FOR_ADMIN_APPROVAL') return '/astrologer/pending';
  return '/astrologer/onboarding';
}
