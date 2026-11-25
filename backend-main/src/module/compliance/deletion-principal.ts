import type { Auth } from 'firebase-admin/auth';
type Users = {
  getUserByFirebaseUid: (uid: string) => Promise<{
    id: string;
    role: { name: string } | null;
    phone?: string | null;
  } | null>;
};
export async function verifiedDeletionOwner(
  auth: Pick<Auth, 'verifyIdToken' | 'getUser'>,
  users: Users,
  token: string,
  now = Date.now() / 1000,
) {
  if (typeof token !== 'string' || !token || token.length > 16384)
    throw new Error('IDENTITY_REQUIRED');
  try {
    const proof = await auth.verifyIdToken(token, true);
    if (
      !Number.isSafeInteger(proof.auth_time) ||
      now - proof.auth_time > 300 ||
      proof.auth_time > now + 30
    )
      throw Error();
    const record = await auth.getUser(proof.uid),
      provider = proof.firebase?.sign_in_provider;
    if (
      record.disabled ||
      !['google.com', 'password', 'phone'].includes(provider)
    )
      throw Error();
    const linked = record.providerData.find(
      (item) => item.providerId === provider,
    );
    if (!linked) throw Error();
    if (provider === 'phone') {
      if (
        !proof.phone_number ||
        record.phoneNumber !== proof.phone_number ||
        linked.phoneNumber !== proof.phone_number
      )
        throw Error();
    } else if (
      !proof.email_verified ||
      !record.emailVerified ||
      record.email?.toLowerCase() !== proof.email?.toLowerCase() ||
      linked.email?.toLowerCase() !== proof.email?.toLowerCase()
    )
      throw Error();
    if (
      provider === 'google.com' &&
      !proof.firebase.identities?.['google.com']?.includes(linked.uid)
    )
      throw Error();
    const user = await users.getUserByFirebaseUid(proof.uid);
    if (
      !user ||
      !['USER', 'CUSTOMER', 'ASTROLOGER'].includes(user.role?.name ?? '')
    )
      throw Error();
    // Inactive/blocked ASP accounts may ask for status or erasure without being unblocked.
    return { userId: user.id, uid: proof.uid };
  } catch {
    throw new Error('RECENT_OWNER_PROOF_REQUIRED');
  }
}
