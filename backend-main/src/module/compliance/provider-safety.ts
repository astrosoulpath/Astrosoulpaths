export function assertProviderSafety(
  env: NodeJS.ProcessEnv,
  kind: 'firebase' | 'play',
) {
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0')
    throw new Error('PROVIDER_TLS_VERIFICATION_REQUIRED');
  if (
    kind === 'firebase' &&
    env.NODE_ENV === 'production' &&
    (env.FIREBASE_AUTH_EMULATOR_HOST ||
      env.FIREBASE_PROJECT_ID?.startsWith('demo-'))
  )
    throw new Error('PRODUCTION_EMULATOR_REJECTED');
}
