import { Sql } from './database';
export class ComplianceNotifications {
  constructor(private readonly db: Sql) {}
  async drain(enabled = false) {
    if (!enabled) return 0; // Independent inbox gate; this class never sends FCM/email.
    return this.db.transaction(async (tx) => {
      const rows = await tx.query<{
        event_key: string;
        user_id: string;
        kind: string;
        payload: object;
      }>(`SELECT * FROM asp_compliance.outbox
        WHERE dispatched_at IS NULL AND kind IN ('SUBSCRIPTION_PURCHASED','SUBSCRIPTION_REFUNDED','SUBSCRIPTION_EXPIRED')
        ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 50`);
      for (const row of rows) {
        await tx.query(
          `INSERT INTO public.app_notifications(id,"userId",title,body,type,data,"isRead","createdAt","updatedAt")
          VALUES($1,$2,$3,$4,$5,$6::jsonb,false,now(),now()) ON CONFLICT(id) DO NOTHING RETURNING id`,
          [
            'play:' + row.event_key,
            row.user_id,
            row.kind === 'SUBSCRIPTION_EXPIRED'
              ? 'Subscription expired'
              : 'Subscription update',
            row.kind === 'SUBSCRIPTION_REFUNDED'
              ? 'Your subscription access has been updated following a refund.'
              : row.kind === 'SUBSCRIPTION_EXPIRED'
                ? 'Your paid access period has ended.'
                : 'Your subscription payment was verified.',
            row.kind,
            JSON.stringify(row.payload),
          ],
        );
        await tx.query(
          'UPDATE asp_compliance.outbox SET dispatched_at=now() WHERE event_key=$1 RETURNING event_key',
          [row.event_key],
        );
      }
      return rows.length;
    });
  }
}
