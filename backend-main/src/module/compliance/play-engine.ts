import { randomUUID } from 'node:crypto';
import { Sql } from './database';
import { SecretBox, accountBinding, tokenHash } from './secrets';
import type { Publisher } from './play-provider';
export const PLAY_PRODUCTS = {
  asp_horoscope_30d_v1: {
    plan: 'DAILY_HOROSCOPE_MONTHLY',
    days: 30,
    amount: '1',
    currency: 'USD',
    role: 'CUSTOMER',
  },
  asp_kundli_365d_v1: {
    plan: 'ASTROLOGER_KUNDLI_YEARLY',
    days: 365,
    amount: '3500',
    currency: 'INR',
    role: 'ASTROLOGER',
  },
} as const;
type ProductId = keyof typeof PLAY_PRODUCTS;
export type ApprovedQuote = { amount: string; currency: string };
export const BASE_QUOTES: Readonly<Record<string, ApprovedQuote>> = {
  'asp_horoscope_30d_v1:US': { amount: '1', currency: 'USD' },
  'asp_kundli_365d_v1:IN': { amount: '3500', currency: 'INR' },
};
function quoteNanos(value: string) {
  if (!/^(0|[1-9][0-9]*)(\.[0-9]{1,9})?$/.test(value))
    throw new Error('APPROVED_PRICE_REQUIRED');
  const [units, fraction = ''] = value.split('.');
  return BigInt(units) * 1000000000n + BigInt(fraction.padEnd(9, '0'));
}
type PurchaseRow = {
  token_hash: string;
  order_id: string;
  user_id: string;
  product_id: ProductId;
  plan_name: string;
  purchased_at: Date;
  days: number;
  revoked: boolean;
  finalized: boolean;
  subscription_id: string;
  start_at: Date;
  end_at: Date;
};
type Receipt = {
  orderId?: string;
  obfuscatedExternalAccountId?: string;
  purchaseCompletionTime?: string;
  regionCode?: string;
  purchaseStateContext?: { purchaseState?: string };
  productLineItem?: Array<{
    productId?: string;
    productOfferDetails?: {
      quantity?: number;
      refundableQuantity?: number;
      consumptionState?: string;
    };
  }>;
};
type Money = { currencyCode?: string; units?: string; nanos?: number };
type VerifiedOrder = {
  orderId?: string;
  purchaseToken?: string;
  state?: string;
  total?: Money;
  tax?: Money;
  lineItems?: Array<{
    productId?: string;
    listingPrice?: Money;
    oneTimePurchaseDetails?: { quantity?: number };
  }>;
};
function nanos(money: Money | undefined) {
  if (
    !money ||
    !/^[0-9]+$/.test(money.units ?? '0') ||
    !Number.isInteger(money.nanos ?? 0) ||
    (money.nanos ?? 0) < 0 ||
    (money.nanos ?? 0) >= 1e9
  )
    throw new Error('INVALID_PROVIDER_MONEY');
  return BigInt(money.units ?? '0') * 1000000000n + BigInt(money.nanos ?? 0);
}
function moneyDecimal(value: bigint) {
  return (
    (value / 1000000000n).toString() +
    '.' +
    (value % 1000000000n).toString().padStart(9, '0')
  );
}
export class PlayEngine {
  constructor(
    private readonly db: Sql,
    private readonly publisher: Publisher,
    private readonly box: SecretBox,
    private readonly bindingKey: Buffer,
    private readonly enabled = false,
    private readonly catalogueApproved = false,
    private readonly approvedRegions: readonly string[] = [],
    private readonly approvedQuotes: Readonly<
      Record<string, ApprovedQuote>
    > = BASE_QUOTES,
  ) {
    for (const [key, quote] of Object.entries(this.approvedQuotes)) {
      if (
        !/^[a-z0-9_]+:[A-Z]{2}$/.test(key) ||
        !quote ||
        !/^[A-Z]{3}$/.test(quote.currency)
      )
        throw new Error('APPROVED_PRICE_REQUIRED');
      const amount = quoteNanos(quote.amount),
        base = BASE_QUOTES[key];
      if (
        base &&
        (base.currency !== quote.currency || amount !== quoteNanos(base.amount))
      )
        throw new Error('BASE_PRICE_CHANGE_NOT_AUTHORIZED');
    }
  }
  binding(userId: string) {
    return accountBinding(userId, this.bindingKey);
  }
  quotes(product: string) {
    return Object.entries(this.approvedQuotes)
      .filter(
        ([key]) =>
          key.startsWith(product + ':') &&
          this.approvedRegions.includes(key.split(':')[1]),
      )
      .map(([, quote]) => {
        if (!/^[A-Z]{3}$/.test(quote.currency))
          throw new Error('APPROVED_PRICE_REQUIRED');
        quoteNanos(quote.amount);
        return quote;
      });
  }
  async registerBinding(userId: string) {
    if (!this.enabled || !this.catalogueApproved)
      throw new Error('PLAY_BILLING_DISABLED');
    const binding = this.binding(userId);
    await this.db.query(
      'INSERT INTO asp_compliance.play_account_binding(binding,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING binding',
      [binding, userId],
    );
    return binding;
  }
  async reconcileNotification(token: string) {
    if (!this.enabled || !this.catalogueApproved)
      throw new Error('PLAY_BILLING_DISABLED');
    const receipt = (await this.publisher.get(token)) as Receipt;
    const owners = await this.db.query<{ user_id: string }>(
      `SELECT user_id FROM asp_compliance.play_purchase WHERE token_hash=$1
      UNION SELECT user_id FROM asp_compliance.play_account_binding WHERE binding=$2`,
      [tokenHash(token), receipt?.obfuscatedExternalAccountId ?? ''],
    );
    if (owners.length !== 1) throw new Error('PURCHASE_BINDING_REQUIRED');
    return this.verify(owners[0].user_id, token);
  }
  async verify(userId: string, token: string, now = new Date()) {
    if (!this.enabled || !this.catalogueApproved)
      throw new Error('PLAY_BILLING_DISABLED');
    if (!token || token.length > 8192) throw new Error('INVALID_PURCHASE');
    const hash = tokenHash(token),
      receipt = (await this.publisher.get(token)) as Receipt;
    if (
      !receipt ||
      !this.approvedRegions.includes(receipt.regionCode ?? '') ||
      receipt.obfuscatedExternalAccountId !== this.binding(userId) ||
      !receipt.orderId ||
      receipt.orderId.length > 200 ||
      receipt.productLineItem?.length !== 1
    )
      throw new Error('PURCHASE_BINDING_REJECTED');
    const item = receipt.productLineItem[0],
      product = item.productId as ProductId,
      definition = PLAY_PRODUCTS[product];
    if (
      !Object.hasOwn(PLAY_PRODUCTS, product) ||
      !definition ||
      item.productOfferDetails?.quantity !== 1
    )
      throw new Error('PRODUCT_OR_QUANTITY_REJECTED');
    const state = receipt.purchaseStateContext?.purchaseState;
    if (state === 'PENDING')
      return { status: 'PENDING', fulfilled: false, providerFinalized: false };
    const purchased = new Date(receipt.purchaseCompletionTime ?? '');
    if (
      !Number.isFinite(purchased.getTime()) ||
      purchased.getTime() > now.getTime() + 30000
    )
      throw new Error('INVALID_PURCHASE_TIME');
    const order = (await this.publisher.order(
      receipt.orderId,
    )) as VerifiedOrder;
    if (
      order?.orderId !== receipt.orderId ||
      order.purchaseToken !== token ||
      order.lineItems?.length !== 1 ||
      order.lineItems[0].productId !== product ||
      order.lineItems[0].oneTimePurchaseDetails?.quantity !== 1
    )
      throw new Error('ORDER_BINDING_REJECTED');
    const revoked =
      state === 'CANCELLED' ||
      item.productOfferDetails.refundableQuantity === 0 ||
      ['REFUNDED', 'CANCELED'].includes(order.state ?? '');
    if (order.state === 'PARTIALLY_REFUNDED') {
      await this.db.query(
        `INSERT INTO asp_compliance.outbox(event_key,user_id,kind,payload)
        VALUES($1,$2,'PURCHASE_REVIEW_REQUIRED',$3::jsonb) ON CONFLICT DO NOTHING RETURNING event_key`,
        [
          hash + ':partial-refund',
          userId,
          JSON.stringify({
            orderId: receipt.orderId,
            reason: 'PARTIAL_REFUND_POLICY_REVIEW',
          }),
        ],
      );
      return {
        status: 'REVIEW_REQUIRED',
        fulfilled: false,
        providerFinalized: false,
      };
    }
    if (!revoked) {
      const listing = order.lineItems[0].listingPrice,
        quote = this.approvedQuotes[product + ':' + receipt.regionCode];
      if (!quote || !/^[A-Z]{3}$/.test(quote.currency))
        throw new Error('REGIONAL_PRICE_NOT_APPROVED');
      const expected = quoteNanos(quote.amount);
      if (
        order.state !== 'PROCESSED' ||
        listing?.currencyCode !== quote.currency ||
        nanos(listing) !== expected ||
        order.total?.currencyCode !== quote.currency ||
        (order.tax && order.tax.currencyCode !== quote.currency) ||
        (nanos(order.total) !== expected &&
          nanos(order.total) - nanos(order.tax ?? { units: '0' }) !== expected)
      )
        throw new Error('APPROVED_PRICE_MISMATCH');
    }
    if (
      !revoked &&
      (state !== 'PURCHASED' ||
        item.productOfferDetails.refundableQuantity !== 1)
    )
      throw new Error('PURCHASE_NOT_PAID');
    const saved = await this.db.transaction(async (tx) => {
      const [user] = await tx.query<{
        isActive: boolean;
        isBlocked: boolean;
        role: string;
        approved: boolean;
        verified: boolean;
      }>(
        `SELECT u."isActive",u."isBlocked",r.name AS role,
        COALESCE(a."isApproved",false) AS approved,COALESCE(a."isVerified",false) AS verified FROM public."User" u
        JOIN public."Role" r ON r.id=u."roleId" LEFT JOIN public."Astrologer" a ON a."userId"=u.id WHERE u.id=$1 FOR UPDATE OF u`,
        [userId],
      );
      const [old] = await tx.query<PurchaseRow>(
        'SELECT * FROM asp_compliance.play_purchase WHERE token_hash=$1 FOR UPDATE',
        [hash],
      );
      if (
        !user ||
        ((!user.isActive ||
          user.isBlocked ||
          user.role === 'ADMIN' ||
          (definition.role === 'ASTROLOGER' &&
            (user.role !== 'ASTROLOGER' ||
              !user.approved ||
              !user.verified))) &&
          !(old && (revoked || old.revoked)))
      )
        throw new Error('ACCOUNT_NOT_ELIGIBLE');
      const [plan] = await tx.query<{
        id: string;
        price: string;
        currency: string;
        durationDays: number;
      }>(
        `SELECT id,price::text,currency,"durationDays" FROM public."SubscriptionPlan" WHERE name=$1 AND "isActive"=true`,
        [definition.plan],
      );
      if (
        !plan ||
        Number(plan.price) !== Number(definition.amount) ||
        plan.currency !== definition.currency ||
        plan.durationDays !== definition.days
      )
        throw new Error('PLAN_POLICY_MISMATCH');
      if (
        old &&
        (old.user_id !== userId ||
          old.order_id !== receipt.orderId ||
          old.product_id !== product)
      )
        throw new Error('PURCHASE_ALREADY_BOUND');
      if (!old && revoked) throw new Error('REVOKED_PURCHASE_NOT_GRANTED');
      if (!old) {
        await tx.query(
          `INSERT INTO asp_compliance.play_purchase(token_hash,order_id,user_id,product_id,plan_name,purchased_at,days,currency,amount,
          subscription_id,start_at,end_at,token_cipher,gross_currency,gross_amount,tax_amount) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::numeric,$10,$6,$6,$11,$12,$13::numeric,$14::numeric) RETURNING token_hash`,
          [
            hash,
            receipt.orderId,
            userId,
            product,
            definition.plan,
            purchased,
            definition.days,
            definition.currency,
            definition.amount,
            randomUUID(),
            this.box.seal(token, hash),
            order.total!.currencyCode,
            moneyDecimal(nanos(order.total)),
            moneyDecimal(nanos(order.tax ?? { units: '0' })),
          ],
        );
      }
      // Revocation is monotonic: stale purchase events can never undo a refund.
      if (revoked)
        await tx.query(
          'UPDATE asp_compliance.play_purchase SET revoked=true WHERE token_hash=$1 RETURNING token_hash',
          [hash],
        );
      const grants = await tx.query<PurchaseRow>(
        'SELECT * FROM asp_compliance.play_purchase WHERE user_id=$1 AND plan_name=$2 ORDER BY purchased_at,order_id FOR UPDATE',
        [userId, definition.plan],
      );
      const [external] = await tx.query<{ end_at: Date | null }>(
        `SELECT MAX(s."endDate") AS end_at FROM public."Subscription" s
        WHERE s."userId"=$1 AND s."subscriptionPlanId"=$2 AND s."subscriptionStatus"='ACTIVE'
        AND s.id NOT IN(SELECT subscription_id FROM asp_compliance.play_purchase)`,
        [userId, plan.id],
      );
      let previous = external?.end_at?.getTime() ?? 0;
      for (const grant of grants) {
        const start = new Date(
            Math.max(grant.purchased_at.getTime(), previous),
          ),
          end = new Date(start.getTime() + grant.days * 86400000);
        if (!grant.revoked) previous = end.getTime();
        await tx.query(
          'UPDATE asp_compliance.play_purchase SET start_at=$2,end_at=$3 WHERE token_hash=$1 RETURNING token_hash',
          [grant.token_hash, start, end],
        );
        const status = grant.revoked
          ? 'CANCELLED'
          : end <= now
            ? 'EXPIRED'
            : 'ACTIVE';
        await tx.query(
          `INSERT INTO public."Subscription"(id,"userId","subscriptionPlanId","subscriptionStatus",amount,currency,"startDate","endDate","createdAt","updatedAt")
          VALUES($1,$2,$3,$4::"SubscriptionStatus",$5::numeric,$6,$7,$8,now(),now()) ON CONFLICT(id) DO UPDATE SET "subscriptionStatus"=EXCLUDED."subscriptionStatus",
          "startDate"=EXCLUDED."startDate","endDate"=EXCLUDED."endDate","updatedAt"=now() RETURNING id`,
          [
            grant.subscription_id,
            userId,
            plan.id,
            status,
            definition.amount,
            definition.currency,
            start,
            end,
          ],
        );
      }
      const [current] = await tx.query<PurchaseRow>(
        'SELECT * FROM asp_compliance.play_purchase WHERE token_hash=$1',
        [hash],
      );
      await this.refreshCanonical(tx, userId, now);
      const event = revoked
        ? 'SUBSCRIPTION_REFUNDED'
        : 'SUBSCRIPTION_PURCHASED';
      await tx.query(
        `INSERT INTO asp_compliance.outbox(event_key,user_id,kind,payload) VALUES($1,$2,$3,$4::jsonb) ON CONFLICT DO NOTHING RETURNING event_key`,
        [
          hash + ':' + event,
          userId,
          event,
          JSON.stringify({
            subscriptionId: current.subscription_id,
            plan: definition.plan,
            role: definition.role,
            expiresAt: current.end_at,
          }),
        ],
      );
      return current;
    });
    if (saved.revoked)
      return { status: 'REVOKED', fulfilled: false, providerFinalized: true };
    let finalized = saved.finalized;
    if (!finalized) {
      try {
        if (
          item.productOfferDetails.consumptionState !==
          'CONSUMPTION_STATE_CONSUMED'
        )
          await this.publisher.consume(product, token);
        await this.db.query(
          'UPDATE asp_compliance.play_purchase SET finalized=true WHERE token_hash=$1 RETURNING token_hash',
          [hash],
        );
        finalized = true;
      } catch {
        return {
          status: 'PROVIDER_RETRY',
          fulfilled: true,
          providerFinalized: false,
        };
      }
    }
    return {
      status: saved.end_at <= now ? 'EXPIRED' : 'ACTIVE',
      fulfilled: true,
      providerFinalized: finalized,
    };
  }
  async expire(now = new Date()) {
    if (!this.enabled) throw new Error('PLAY_BILLING_DISABLED');
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<{
        id: string;
        userId: string;
        endDate: Date;
      }>(
        `UPDATE public."Subscription" s SET "subscriptionStatus"='EXPIRED',"updatedAt"=now()
        FROM asp_compliance.play_purchase p WHERE s.id=p.subscription_id AND s."subscriptionStatus"='ACTIVE' AND s."endDate"<=$1 AND NOT p.revoked
        RETURNING s.id,s."userId",s."endDate"`,
        [now],
      );
      for (const row of rows)
        await tx.query(
          `INSERT INTO asp_compliance.outbox(event_key,user_id,kind,payload) VALUES($1,$2,'SUBSCRIPTION_EXPIRED',$3::jsonb) ON CONFLICT DO NOTHING RETURNING event_key`,
          [
            row.id + ':expired',
            row.userId,
            JSON.stringify({ subscriptionId: row.id, expiresAt: row.endDate }),
          ],
        );
      for (const userId of new Set(rows.map((row) => row.userId)))
        await this.refreshCanonical(tx, userId, now);
      return rows.length;
    });
  }
  async cancelRenewal(userId: string, product: ProductId) {
    if (!this.enabled || !Object.hasOwn(PLAY_PRODUCTS, product))
      throw new Error('PLAY_BILLING_DISABLED');
    // Fixed-duration purchases have no automatic charge. Explicit cancellation must not confiscate paid time.
    const rows = await this.db.query<{ end_at: Date }>(
      `UPDATE asp_compliance.play_purchase SET renewal_cancelled=true
      WHERE user_id=$1 AND product_id=$2 AND NOT revoked RETURNING end_at`,
      [userId, product],
    );
    return {
      automaticRenewal: false,
      accessUntil: rows.reduce<Date | null>(
        (latest, row) => (!latest || row.end_at > latest ? row.end_at : latest),
        null,
      ),
    };
  }
  private async refreshCanonical(tx: Sql, userId: string, now: Date) {
    const [active] = await tx.query<{ plan_id: string; state: string }>(
      `SELECT "subscriptionPlanId" AS plan_id,'ACTIVE' AS state FROM public."Subscription"
      WHERE "userId"=$1 AND "subscriptionStatus"='ACTIVE' AND "startDate"<=$2 AND "endDate">$2 ORDER BY "createdAt" DESC,id LIMIT 1`,
      [userId, now],
    );
    const [free] = active
      ? []
      : await tx.query<{ plan_id: string; state: string }>(
          `SELECT id AS plan_id,'FREE' AS state FROM public."SubscriptionPlan" WHERE name='FREE' AND price=0 AND "isActive"=true`,
        );
    const target = active ?? free;
    if (!target) throw new Error('CANONICAL_PLAN_MISSING');
    await tx.query(
      'UPDATE public."User" SET "subscriptionPlanId"=$2,"subscriptionStatus"=$3::"SubscriptionStatus" WHERE id=$1 RETURNING id',
      [userId, target.plan_id, target.state],
    );
  }
}
