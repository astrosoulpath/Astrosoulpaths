import type { Portal, SessionResult } from './public-auth';

type PhoneUser = {
  uid: string;
  phoneNumber: string | null;
  getIdToken(forceRefresh: boolean): Promise<string>;
};

/** Firebase proof never grants a website role or merges canonical accounts. */
export async function exchangeFirebasePhoneProof(
  auth: { currentUser: PhoneUser | null },
  user: PhoneUser,
  expectedPhone: string,
  portal: Portal,
  isCurrent: () => boolean,
  exchange: (path: string, body: object) => Promise<SessionResult>,
) {
  if (!['customer', 'astrologer'].includes(portal))
    throw new Error('Unsupported phone sign-in portal.');
  if (!/^\+[1-9]\d{9,14}$/.test(expectedPhone) || user.phoneNumber !== expectedPhone)
    throw new Error('The verified phone does not match this sign-in request.');
  if (!isCurrent() || auth.currentUser?.uid !== user.uid)
    throw new Error('The account changed. Start sign-in again.');
  const idToken = await user.getIdToken(true);
  if (!idToken || !isCurrent() || auth.currentUser?.uid !== user.uid)
    throw new Error('The account changed. Start sign-in again.');
  return exchange('/auth/firebase/phone', { idToken, portal });
}
