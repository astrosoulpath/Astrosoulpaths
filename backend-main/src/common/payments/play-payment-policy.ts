/** Server-side classification; never trust platform/provider assertions in a request body. */
export type Product =
  | 'CUSTOMER_HOROSCOPE'
  | 'ASTROLOGER_KUNDLI'
  | 'LIVE_ONE_TO_ONE'
  | 'SHARED_WALLET';
export function playPaymentDecision(
  product: Product,
  evidence: {
    oneToOneHuman?: boolean;
    replayable?: boolean;
    approvedAlternativeProgram?: boolean;
  } = {},
) {
  if (
    product === 'LIVE_ONE_TO_ONE' &&
    evidence.oneToOneHuman === true &&
    evidence.replayable === false
  )
    return 'RAZORPAY_EXCEPTION_REQUIRES_APPROVED_SERVER_CATALOGUE' as const;
  if (product === 'SHARED_WALLET')
    return 'BLOCK_MIXED_PURPOSE_RAZORPAY' as const;
  if (evidence.approvedAlternativeProgram === true)
    return 'APPROVED_REGIONAL_PROGRAM_ONLY' as const;
  return 'GOOGLE_PLAY_BILLING_REQUIRED' as const;
}
// No client platform header or country/IP bypass. Unsupported purchase paths fail closed.
export function assertPlayProvider(product: Product, provider: string) {
  if (provider !== 'GOOGLE_PLAY')
    throw new Error(`PLAY_PURCHASE_NOT_AVAILABLE:${product}`);
  // Token verification, product/price/duration mapping and entitlement delivery are not implemented yet.
  throw new Error('PLAY_SERVER_VERIFICATION_NOT_IMPLEMENTED');
}
