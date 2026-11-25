import { DeletionStore, RequestRow } from './deletion-store';
export type ApprovedErasureConfig = {
  enabled: boolean;
  approved: boolean;
  version: string;
  approvalExpiresAt: number;
  approvedTables: readonly string[];
  retention: Readonly<
    Record<string, { legalBasis: string; deleteAfter: number }>
  >;
};
export interface DeletionSteps {
  inventoryCheck: () => Promise<void>;
  disconnectAndRevoke: (userId: string) => Promise<void>;
  obligationsRemain: (userId: string) => Promise<boolean>;
  stopFutureBilling: (userId: string) => Promise<void>;
  eraseStorageAndProviders: (userId: string) => Promise<void>;
  eraseDatabase: (userId: string, tables: readonly string[]) => Promise<void>;
}
export class DeletionWorker {
  constructor(
    private readonly store: DeletionStore,
    private readonly steps: DeletionSteps,
    private readonly policy: ApprovedErasureConfig,
  ) {}
  // No scheduler, queue consumer or startup hook. Caller must explicitly invoke an approved batch.
  async run(id: string, now = Date.now()) {
    if (
      this.policy.enabled !== true ||
      this.policy.approved !== true ||
      typeof this.policy.version !== 'string' ||
      !/^[A-Za-z0-9_.:-]{1,128}$/.test(this.policy.version) ||
      !Number.isSafeInteger(this.policy.approvalExpiresAt) ||
      this.policy.approvalExpiresAt <= now
    )
      throw new Error('ERASURE_NOT_APPROVED');
    for (const category of ['canonical', 'finance', 'consultation']) {
      const retention = this.policy.retention?.[category];
      if (
        typeof retention?.legalBasis !== 'string' ||
        !retention.legalBasis.trim() ||
        !Number.isSafeInteger(retention.deleteAfter) ||
        retention.deleteAfter <= now
      )
        throw new Error('BOUNDED_RETENTION_APPROVAL_REQUIRED');
    }
    await this.steps.inventoryCheck();
    const row = await this.store.claim(id);
    if (!row) return { status: 'NOT_CLAIMED' };
    try {
      // Revoke/disconnect on EVERY retry. Stage0 completion makes automatic reactivation unavailable.
      await this.steps.disconnectAndRevoke(row.user_id);
      if (row.stage < 1) {
        await this.store.checkpoint(row, 1, this.policy.version);
        row.stage = 1;
      }
      if (await this.steps.obligationsRemain(row.user_id)) {
        await this.store.finish(row, 'HOLD', 'OBLIGATION_HOLD');
        return { status: 'HOLD' };
      }
      if (row.stage < 2) {
        await this.steps.stopFutureBilling(row.user_id);
        await this.advance(row, 2);
      }
      if (row.stage < 3) {
        await this.steps.eraseStorageAndProviders(row.user_id);
        await this.advance(row, 3);
      }
      if (row.stage < 4) {
        await this.steps.eraseDatabase(row.user_id, this.policy.approvedTables);
        await this.advance(row, 4);
      }
      await this.advance(row, 5);
      await this.store.finish(row, 'COMPLETED');
      return { status: 'COMPLETED' };
    } catch {
      await this.store.finish(row, 'RETRY', 'ERASURE_RETRY');
      return { status: 'RETRY' };
    }
  }
  private async advance(row: RequestRow, stage: number) {
    await this.store.checkpoint(row, stage, this.policy.version);
    row.stage = stage;
  }
}
