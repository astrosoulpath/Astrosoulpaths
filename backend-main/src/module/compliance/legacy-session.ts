import type { SupabaseClient } from '@supabase/supabase-js';
export async function revokeLegacySessions(
  client: SupabaseClient,
  expectedUserId: string,
  userAccessJwt?: string,
) {
  if (
    !userAccessJwt ||
    userAccessJwt.length > 16384 ||
    userAccessJwt.split('.').length !== 3
  )
    throw new Error('LEGACY_SESSION_PROOF_REQUIRED');
  const { data, error } = await client.auth.getUser(userAccessJwt);
  if (error || !data.user || data.user.id !== expectedUserId)
    throw new Error('LEGACY_SESSION_OWNER_MISMATCH');
  const result = await client.auth.admin.signOut(userAccessJwt, 'global');
  if (result.error) throw new Error('LEGACY_SESSION_REVOCATION_RETRY');
}
