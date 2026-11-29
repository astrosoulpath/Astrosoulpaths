import { requireKundliDataCoverage } from './kundli-data-inventory';
import { Sql } from './database';
import { SecretBox, tokenHash } from './secrets';
import { DeletionStore, PersonalDataEraser, DataRule } from './deletion-store';
import { DeletionWorker, ApprovedErasureConfig } from './deletion-worker';
import {
  FirebaseErasure,
  PrivateLocalStorageErasure,
  AccountSocketDisconnector,
} from './erasure-adapters';
export type Resource = {
  kind: 'firebase' | 'supabase' | 'blob' | 'subject';
  ref: string;
};
export function createErasureWorker(options: {
  db: Sql;
  box: SecretBox;
  policy: ApprovedErasureConfig;
  rules: readonly DataRule[];
  firebase: FirebaseErasure;
  storage: PrivateLocalStorageErasure;
  sockets: AccountSocketDisconnector;
  resources: (userId: string) => Promise<readonly Resource[]>;
  inventoryCheck: () => Promise<void>;
  obligationsRemain: (userId: string) => Promise<boolean>;
  stopFutureBilling: (userId: string) => Promise<void>;
  eraseSupabase: (uid: string) => Promise<void>;
  revokeSupabase: (uid: string) => Promise<void>;
  approvedSchemaHash: string;
}) {
  const { db, box } = options,
    store = new DeletionStore(db),
    eraser = new PersonalDataEraser(
      db,
      options.rules,
      options.approvedSchemaHash,
    );
  async function snapshot(userId: string) {
    const [request] = await db.query<{ id: string }>(
      'SELECT id FROM asp_compliance.deletion_request WHERE user_id=$1',
      [userId],
    );
    if (!request) throw new Error('REQUEST_REQUIRED');
    const old = await db.query<{
      kind: Resource['kind'];
      ref_cipher: string;
      ref_hash: string;
    }>(
      'SELECT kind,ref_cipher,ref_hash FROM asp_compliance.deletion_resource WHERE request_id=$1',
      [request.id],
    );
    if (old.length)
      return old.map((row) => ({
        kind: row.kind,
        ref: box.open(
          row.ref_cipher,
          request.id + ':' + row.kind + ':' + row.ref_hash,
        ),
      }));
    const resources = await options.resources(userId);
    if (!resources.length) throw new Error('RESOURCE_INVENTORY_REQUIRED');
    await db.transaction(async (tx) => {
      for (const resource of resources) {
        const hash = tokenHash(resource.ref);
        await tx.query(
          `INSERT INTO asp_compliance.deletion_resource(request_id,kind,ref_hash,ref_cipher) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING ref_hash`,
          [
            request.id,
            resource.kind,
            hash,
            box.seal(
              resource.ref,
              request.id + ':' + resource.kind + ':' + hash,
            ),
          ],
        );
      }
    });
    return resources;
  }
  return new DeletionWorker(
    store,
    {
      inventoryCheck: async () => {
        requireKundliDataCoverage(options.rules, options.policy.approvedTables);
        for (const rule of options.rules.filter(
          (value) => value.action === 'RETAIN' && value.category !== 'config',
        )) {
          const retention = options.policy.retention?.[rule.category];
          if (
            !retention?.legalBasis?.trim() ||
            !Number.isSafeInteger(retention.deleteAfter) ||
            retention.deleteAfter <= Date.now()
          )
            throw new Error('BOUNDED_RETENTION_APPROVAL_REQUIRED');
        }
        await options.inventoryCheck();
        await eraser.assertInventory(options.policy.approvedTables);
      },
      disconnectAndRevoke: async (id) => {
        const [subject] = await db.query<{ name: string }>(
          'SELECT r.name FROM public."User" u JOIN public."Role" r ON r.id=u."roleId" WHERE u.id=$1',
          [id],
        );
        if (
          !subject ||
          !['USER', 'CUSTOMER', 'ASTROLOGER'].includes(subject.name)
        )
          throw new Error('PROTECTED_ACCOUNT_ROLE');
        const resources = await snapshot(id);
        await options.sockets.disconnect(
          id,
          resources
            .filter((row) => row.kind === 'subject')
            .map((row) => row.ref),
        );
        for (const row of resources) {
          if (row.kind === 'firebase') await options.firebase.revoke(row.ref);
          if (row.kind === 'supabase') await options.revokeSupabase(row.ref);
        }
      },
      obligationsRemain: options.obligationsRemain,
      stopFutureBilling: options.stopFutureBilling,
      eraseStorageAndProviders: async (id) => {
        const resources = await snapshot(id);
        await options.storage.eraseOwned(
          id,
          resources.filter((row) => row.kind === 'blob').map((row) => row.ref),
        );
        for (const row of resources) {
          if (row.kind === 'firebase') await options.firebase.erase(row.ref);
          if (row.kind === 'supabase') await options.eraseSupabase(row.ref);
        }
      },
      eraseDatabase: (id, tables) => eraser.erase(id, tables),
    },
    options.policy,
  );
}
