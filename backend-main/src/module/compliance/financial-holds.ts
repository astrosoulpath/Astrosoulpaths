import type { PrismaClient } from '@prisma/client';
import type { Sql } from './database';
/** No refunds, payouts, fee changes or gateway calls. Unknown mandates remain a hold. */
export class PrismaDeletionObligations {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly db: Sql,
  ) {}
  async unresolved(userId: string) {
    const [wallet, calls, payments, mandates, play] = await Promise.all([
      this.prisma.wallet.findUnique({
        where: { userId },
        select: {
          balance: true,
          paidBalance: true,
          freeBalance: true,
          lockedBalance: true,
        },
      }),
      this.prisma.callSession.count({
        where: {
          OR: [{ userId }, { astrologerId: userId }],
          endedAt: null,
          expiresAt: { gt: new Date() },
        },
      }),
      this.prisma.paymentOrder.count({ where: { userId, status: 'PENDING' } }),
      this.prisma.subscription.count({
        where: { userId, razorpaySubscriptionId: { not: null } },
      }),
      this.db.query<{ n: number }>(
        'SELECT count(*)::int AS n FROM asp_compliance.play_purchase WHERE user_id=$1 AND NOT finalized AND NOT revoked',
        [userId],
      ),
    ]);
    const balance =
      wallet &&
      [
        wallet.balance,
        wallet.paidBalance,
        wallet.freeBalance,
        wallet.lockedBalance,
      ].some((value) => !Number.isFinite(Number(value)) || Number(value) !== 0);
    return Boolean(balance || calls || payments || mandates || play[0]?.n);
  }
  async stopFutureBilling(userId: string) {
    if (
      await this.prisma.subscription.count({
        where: { userId, razorpaySubscriptionId: { not: null } },
      })
    )
      throw new Error('PROVIDER_MANDATE_REVIEW_REQUIRED');
    // Current Play products are fixed-duration, non-recurring. This marks intent only; paid time is preserved.
    await this.db.query(
      'UPDATE asp_compliance.play_purchase SET renewal_cancelled=true WHERE user_id=$1 AND NOT revoked RETURNING token_hash',
      [userId],
    );
  }
}
