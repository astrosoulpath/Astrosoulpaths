/** Explicit erasure adapter contract. Not registered as a cron, worker or production endpoint. */
export type ErasurePolicy = {
  approved: boolean;
  version: string;
  deadline: number;
  // Complete current data inventory; cannot claim completion with an omitted storage/provider category.
  inventory: readonly string[];
  retained: ReadonlyArray<{
    category: string;
    legalBasis: string;
    deleteAfter: number;
  }>;
};
export interface ErasureAdapter {
  disableAndDisconnect: () => Promise<void>;
  actualInventory: () => Promise<readonly string[]>;
  unresolvedObligations: () => Promise<boolean>;
  cancelFutureBilling: () => Promise<void>;
  eraseProvidersAndBlobs: () => Promise<void>;
  // Must be an atomic, idempotent database transaction preserving retained records/FKs.
  erasePersonalData: (
    retain: readonly string[],
    policyVersion: string,
  ) => Promise<void>;
  markCompleted: (policyVersion: string) => Promise<void>;
}
export async function fulfilDeletion(
  policy: ErasurePolicy,
  adapter: ErasureAdapter,
  now: number,
) {
  if (
    !policy.approved ||
    !policy.version.trim() ||
    !Number.isSafeInteger(policy.deadline) ||
    policy.deadline <= now
  )
    throw new Error('APPROVED_RETENTION_POLICY_REQUIRED');
  if (
    !policy.inventory.length ||
    new Set(policy.inventory).size !== policy.inventory.length
  )
    throw new Error('COMPLETE_DATA_INVENTORY_REQUIRED');
  if (
    policy.retained.some(
      (item) =>
        !policy.inventory.includes(item.category) ||
        !item.legalBasis.trim() ||
        !Number.isSafeInteger(item.deleteAfter) ||
        item.deleteAfter <= now,
    ) ||
    new Set(policy.retained.map((item) => item.category)).size !==
      policy.retained.length
  )
    throw new Error('BOUNDED_LEGAL_RETENTION_REQUIRED');
  const actual = [...(await adapter.actualInventory())].sort();
  if (JSON.stringify(actual) !== JSON.stringify([...policy.inventory].sort()))
    throw new Error('UNREVIEWED_DATA_CATEGORY');
  await adapter.disableAndDisconnect();
  if (await adapter.unresolvedObligations())
    return { status: 'REVIEW_REQUIRED', completed: false };
  // Retrying after provider failure must be safe. Never mark complete merely because access is disabled.
  await adapter.cancelFutureBilling();
  await adapter.eraseProvidersAndBlobs();
  await adapter.erasePersonalData(
    policy.retained.map((item) => item.category),
    policy.version,
  );
  await adapter.markCompleted(policy.version);
  return { status: 'COMPLETED', completed: true };
}
