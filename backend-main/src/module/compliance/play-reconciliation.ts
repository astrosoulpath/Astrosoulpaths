import { Sql } from './database';
import { SecretBox } from './secrets';
import { PlayEngine } from './play-engine';
export class PlayReconciliation {
  constructor(
    private readonly db: Sql,
    private readonly box: SecretBox,
    private readonly engine: PlayEngine,
  ) {}
  // Explicit, bounded invocation only. No automatic startup job or scheduler.
  async retryFinalization(enabled = false) {
    if (!enabled) return { checked: 0, retry: 0 };
    const rows = await this.db.query<{
      user_id: string;
      token_hash: string;
      token_cipher: string;
    }>(`SELECT user_id,token_hash,token_cipher
      FROM asp_compliance.play_purchase WHERE NOT finalized AND NOT revoked ORDER BY created_at LIMIT 50`);
    let retry = 0;
    for (const row of rows)
      try {
        const result = await this.engine.verify(
          row.user_id,
          this.box.open(row.token_cipher, row.token_hash),
        );
        if (!result.providerFinalized) retry++;
      } catch {
        retry++;
      }
    return { checked: rows.length, retry };
  }
}
