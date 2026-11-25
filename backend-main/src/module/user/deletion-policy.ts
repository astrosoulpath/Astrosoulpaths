/** Review candidate only. Never equate queued erasure with completed erasure. */
export type DeletionAccount = {
  id: string;
  isActive: boolean;
  isBlocked: boolean;
  role: { name: string } | null;
};
export function assertDeletionIdentity(
  session: DeletionAccount | null,
  proof: DeletionAccount | null,
  authTime: unknown,
  confirmation: unknown,
  nowSeconds: number,
) {
  if (confirmation !== 'DELETE MY ACCOUNT')
    throw new Error('CONFIRMATION_REQUIRED');
  if (
    !Number.isSafeInteger(authTime) ||
    Number(authTime) > nowSeconds + 30 ||
    nowSeconds - Number(authTime) > 300
  )
    throw new Error('RECENT_REAUTHENTICATION_REQUIRED');
  if (
    !session ||
    !proof ||
    session.id !== proof.id ||
    !session.isActive ||
    session.isBlocked ||
    !proof.isActive ||
    proof.isBlocked
  )
    throw new Error('IDENTITY_MISMATCH');
  const role = session.role?.name.toUpperCase();
  if (
    !['CUSTOMER', 'USER', 'ASTROLOGER'].includes(role ?? '') ||
    proof.role?.name.toUpperCase() !== role
  )
    throw new Error('ACCOUNT_NOT_ELIGIBLE');
}
export type DeletionReceipt = {
  success: true;
  status: 'REQUESTED';
  accountAccess: 'DISABLED';
  erasureCompleted: false;
  providerSessions: 'REVOKED' | 'RETRY_REQUIRED';
};

export async function requestDeletion(deps: {
  recordAndDisable: () => Promise<void>;
  revoke: () => Promise<void>;
}): Promise<DeletionReceipt> {
  // Durable request + canonical access barrier first. Provider failure must never reopen account.
  await deps.recordAndDisable();
  let providerSessions: DeletionReceipt['providerSessions'] = 'REVOKED';
  try {
    await deps.revoke();
  } catch {
    providerSessions = 'RETRY_REQUIRED';
  }
  return {
    success: true,
    status: 'REQUESTED',
    accountAccess: 'DISABLED',
    erasureCompleted: false,
    providerSessions,
  };
}
