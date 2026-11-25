import { randomUUID, createHash } from 'node:crypto';
import { Sql, identifier } from './database';
export type RequestRow = {
  id: string;
  user_id: string;
  state: string;
  stage: number;
  lease: string | null;
  was_active: boolean;
  was_blocked: boolean;
  attempts: number;
};
export class DeletionStore {
  constructor(readonly db: Sql) {}
  async request(userId: string, due: Date) {
    if (!userId || !Number.isFinite(due.getTime()))
      throw new Error('INVALID_REQUEST');
    return this.db.transaction(async (tx) => {
      const [user] = await tx.query<{ isActive: boolean; isBlocked: boolean }>(
        'SELECT "isActive","isBlocked" FROM public."User" WHERE id=$1 FOR UPDATE',
        [userId],
      );
      if (!user) throw new Error('ACCOUNT_NOT_FOUND');
      const [old] = await tx.query<RequestRow>(
        'SELECT * FROM asp_compliance.deletion_request WHERE user_id=$1',
        [userId],
      );
      if (old && old.state !== 'CANCELLED') return old; // Never recreate a completed request.
      if (old) {
        const [reopened] = await tx.query<RequestRow>(
          `UPDATE asp_compliance.deletion_request SET state='REQUESTED',stage=0,
          was_active=$2,was_blocked=$3,due_at=$4,last_error=NULL,lease=NULL,lease_until=NULL,next_attempt_at=now(),updated_at=now()
          WHERE id=$1 AND stage=0 RETURNING *`,
          [old.id, user.isActive, user.isBlocked, due],
        );
        if (!reopened) throw new Error('REQUEST_REVIEW_REQUIRED');
        await tx.query(
          'UPDATE public."User" SET "isActive"=false WHERE id=$1 RETURNING id',
          [userId],
        );
        await tx.query(
          "INSERT INTO asp_compliance.deletion_event(request_id,event,stage) VALUES($1,'REQUESTED',0) RETURNING id",
          [old.id],
        );
        return reopened;
      }
      const [row] = await tx.query<RequestRow>(
        `INSERT INTO asp_compliance.deletion_request
        (id,user_id,was_active,was_blocked,due_at) VALUES($1,$2,$3,$4,$5) RETURNING *`,
        [randomUUID(), userId, user.isActive, user.isBlocked, due],
      );
      await tx.query(
        'UPDATE public."User" SET "isActive"=false WHERE id=$1 RETURNING id',
        [userId],
      );
      await tx.query(
        "INSERT INTO asp_compliance.deletion_event(request_id,event,stage) VALUES($1,'REQUESTED',0) RETURNING id",
        [row.id],
      );
      return row;
    });
  }
  async status(userId: string) {
    const [row] = await this.db.query<{
      state: string;
      stage: number;
      due_at: Date;
      completed_at: Date | null;
      last_error: string | null;
    }>(
      'SELECT state,stage,due_at,completed_at,last_error FROM asp_compliance.deletion_request WHERE user_id=$1',
      [userId],
    );
    return row ?? null;
  }
  async claim(id: string) {
    const lease = randomUUID();
    const [row] = await this.db.query<RequestRow>(
      `UPDATE asp_compliance.deletion_request SET lease=$2,
      lease_until=now()+interval '5 minutes',state='RUNNING',attempts=attempts+1,updated_at=now()
      WHERE id=$1 AND state IN ('REQUESTED','RETRY','HOLD','RUNNING') AND next_attempt_at<=now()
      AND (lease_until IS NULL OR lease_until<now()) RETURNING *`,
      [id, lease],
    );
    return row;
  }
  async checkpoint(row: RequestRow, stage: number, policy: string) {
    const rows = await this.db.query(
      `UPDATE asp_compliance.deletion_request SET stage=$3,policy_version=$4,
      lease_until=now()+interval '5 minutes',updated_at=now() WHERE id=$1 AND lease=$2 AND lease_until>now()
      AND stage<=$3 AND state='RUNNING' RETURNING id`,
      [row.id, row.lease, stage, policy],
    );
    if (rows.length !== 1) throw new Error('LEASE_LOST');
  }
  async finish(
    row: RequestRow,
    state: 'COMPLETED' | 'HOLD' | 'RETRY',
    category: string | null = null,
  ) {
    if (
      category &&
      !['PROVIDER_RETRY', 'OBLIGATION_HOLD', 'ERASURE_RETRY'].includes(category)
    )
      throw new Error('UNSAFE_ERROR_CATEGORY');
    return this.db.transaction(async (tx) => {
      const updated = await tx.query(
        `UPDATE asp_compliance.deletion_request SET state=$3,last_error=$4,
        completed_at=CASE WHEN $3='COMPLETED' THEN now() ELSE NULL END,lease=NULL,lease_until=NULL,
        next_attempt_at=now()+CASE WHEN $3='RETRY' THEN interval '1 minute' ELSE interval '0 seconds' END,
        updated_at=now() WHERE id=$1 AND lease=$2 AND lease_until>now() RETURNING id`,
        [row.id, row.lease, state, category],
      );
      if (updated.length !== 1) throw new Error('LEASE_LOST');
      await tx.query(
        'INSERT INTO asp_compliance.deletion_event(request_id,event,stage) VALUES($1,$2,$3) RETURNING id',
        [row.id, state, row.stage],
      );
      if (state === 'COMPLETED')
        await tx.query(
          'DELETE FROM asp_compliance.deletion_resource WHERE request_id=$1 RETURNING ref_hash',
          [row.id],
        );
      if (state === 'COMPLETED')
        await tx.query(
          'DELETE FROM asp_compliance.play_account_binding WHERE user_id=$1 RETURNING binding',
          [row.user_id],
        );
    });
  }
  // Recovery requires a freshly verified SAME canonical owner. This is not an identity lookup API.
  async cancelBeforeErasure(userId: string) {
    return this.db.transaction(async (tx) => {
      const [row] = await tx.query<RequestRow>(
        `SELECT * FROM asp_compliance.deletion_request WHERE user_id=$1 FOR UPDATE`,
        [userId],
      );
      if (!row || row.stage > 0 || row.state === 'COMPLETED' || row.lease)
        throw new Error('RECOVERY_REQUIRES_REVIEW');
      if (row.state === 'CANCELLED') return;
      await tx.query(
        `UPDATE asp_compliance.deletion_request SET state='CANCELLED',updated_at=now() WHERE id=$1 RETURNING id`,
        [row.id],
      );
      // Never unblock an account. Preserve its prior active/blocked state exactly.
      await tx.query(
        'UPDATE public."User" SET "isActive"=$2 WHERE id=$1 AND "isBlocked"=$3 RETURNING id',
        [userId, row.was_active, row.was_blocked],
      );
      await tx.query(
        "INSERT INTO asp_compliance.deletion_event(request_id,event,stage) VALUES($1,'CANCELLED',0) RETURNING id",
        [row.id],
      );
    });
  }
}

export type DataRule = {
  table: string;
  ownerColumn: string;
  action: 'DELETE' | 'RETAIN' | 'ANONYMIZE';
  category: string;
  nullColumns?: readonly string[];
  falseColumns?: readonly string[];
};
export async function schemaFingerprint(db: Sql) {
  const columns = await db.query(
    `SELECT table_name,column_name,data_type,is_nullable FROM information_schema.columns WHERE table_schema='public' ORDER BY table_name,ordinal_position`,
  );
  return createHash('sha256').update(JSON.stringify(columns)).digest('hex');
}
export class PersonalDataEraser {
  constructor(
    private readonly db: Sql,
    private readonly rules: readonly DataRule[],
    private readonly approvedSchemaHash: string,
  ) {
    for (const rule of rules) {
      identifier(rule.table);
      identifier(rule.ownerColumn);
      for (const col of [
        ...(rule.nullColumns ?? []),
        ...(rule.falseColumns ?? []),
      ]) {
        identifier(col);
        if (/^(id|userId|customerId|ownerId|astrologerId|roleId)$/i.test(col))
          throw new Error('PROTECTED_REFERENCE_COLUMN');
      }
    }
  }
  async assertInventory(approvedTables: readonly string[]) {
    // The registry must cover every public table with an owner/user reference. Unknown tables block erasure.
    if (
      !this.approvedSchemaHash ||
      (await schemaFingerprint(this.db)) !== this.approvedSchemaHash
    )
      throw new Error('UNREVIEWED_DATA_SCHEMA');
    const tables = await this.db.query<{ table_name: string }>(
      `SELECT table_name FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE' AND table_name<>'User'`,
    );
    const actual = tables.map((row) => row.table_name).sort();
    if (
      JSON.stringify(actual) !==
        JSON.stringify([...new Set(approvedTables)].sort()) ||
      actual.some((table) => !this.rules.some((rule) => rule.table === table))
    )
      throw new Error('UNREVIEWED_DATA_TABLE');
    // Finance and consultation history are hard protected; retention approval cannot turn this adapter into a ledger deleter.
    if (
      this.rules.some(
        (rule) =>
          rule.action !== 'RETAIN' &&
          (/^(User|Role|SubscriptionPlan)$|ledger|wallet|payment|refund|payout|consultation|callsession|subscription|earning|bank|transaction|order/i.test(
            rule.table,
          ) ||
            ['finance', 'financial', 'transactions', 'consultation'].includes(
              rule.category,
            )),
      )
    )
      throw new Error('PROTECTED_TRANSACTION_RECORD');
    const links = await this.db.query<{
      parent: string;
      child: string;
    }>(`SELECT p.relname AS parent,c.relname AS child
      FROM pg_constraint f JOIN pg_class p ON p.oid=f.confrelid JOIN pg_class c ON c.oid=f.conrelid
      JOIN pg_namespace n ON n.oid=c.relnamespace WHERE f.contype='f' AND n.nspname='public'`);
    if (
      links.some(
        (link) =>
          this.rules.some(
            (rule) => rule.table === link.parent && rule.action === 'DELETE',
          ) &&
          !this.rules.some(
            (rule) => rule.table === link.child && rule.action === 'DELETE',
          ),
      )
    )
      throw new Error('PROTECTED_RETENTION_DEPENDENCY');
    for (const rule of this.rules.filter(
      (value) => value.action === 'ANONYMIZE',
    )) {
      const columns = await this.db.query<{
        column_name: string;
        is_nullable: string;
        data_type: string;
      }>(
        `SELECT column_name,is_nullable,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1`,
        [rule.table],
      );
      if (
        !(rule.nullColumns?.length || rule.falseColumns?.length) ||
        rule.nullColumns?.some(
          (name) =>
            !columns.some(
              (col) => col.column_name === name && col.is_nullable === 'YES',
            ),
        ) ||
        rule.falseColumns?.some(
          (name) =>
            !columns.some(
              (col) => col.column_name === name && col.data_type === 'boolean',
            ),
        )
      )
        throw new Error('ANONYMIZATION_REVIEW_REQUIRED');
    }
  }
  async erase(userId: string, approvedTables: readonly string[]) {
    await this.assertInventory(approvedTables);
    await this.db.transaction(async (tx) => {
      const [subject] = await tx.query<{ name: string }>(
        `SELECT r.name FROM public."User" u JOIN public."Role" r ON r.id=u."roleId" WHERE u.id=$1 FOR UPDATE OF u`,
        [userId],
      );
      if (
        !subject ||
        !['USER', 'CUSTOMER', 'ASTROLOGER'].includes(subject.name)
      )
        throw new Error('PROTECTED_ACCOUNT_ROLE');
      for (const rule of this.rules)
        if (rule.action === 'DELETE')
          await tx.query(
            `DELETE FROM public.${identifier(rule.table)} WHERE ${identifier(rule.ownerColumn)}=$1 RETURNING ${identifier(rule.ownerColumn)}`,
            [userId],
          );
      for (const rule of this.rules.filter(
        (value) => value.action === 'ANONYMIZE',
      )) {
        const assignments = [
          ...(rule.nullColumns ?? []).map((name) => identifier(name) + '=NULL'),
          ...(rule.falseColumns ?? []).map(
            (name) => identifier(name) + '=false',
          ),
        ];
        await tx.query(
          `UPDATE public.${identifier(rule.table)} SET ${assignments.join(',')} WHERE ${identifier(rule.ownerColumn)}=$1 RETURNING ${identifier(rule.ownerColumn)}`,
          [userId],
        );
      }
      await tx.query(
        `UPDATE public."User" SET name=NULL,email=NULL,phone=NULL,"avatarUrl"=NULL,gender=NULL,"lastLoginAt"=NULL,
        "supabaseId"=$2,"isActive"=false WHERE id=$1 RETURNING id`,
        [userId, 'deleted:' + userId],
      );
    });
  }
}
