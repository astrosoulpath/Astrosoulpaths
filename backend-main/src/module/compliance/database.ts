import type { PrismaClient, Prisma } from '@prisma/client';
export interface Sql {
  query<T extends object = Record<string, unknown>>(
    sql: string,
    values?: unknown[],
  ): Promise<T[]>;
  transaction<T>(fn: (tx: Sql) => Promise<T>): Promise<T>;
}
// No URL or credential discovery. Caller supplies an already-approved Prisma client.
export function prismaSql(client: PrismaClient): Sql {
  return {
    query: <T extends object>(sql: string, values: unknown[] = []) =>
      client.$queryRawUnsafe<T[]>(sql, ...values),
    transaction: async (fn) => {
      for (let attempt = 0; attempt < 3; attempt++)
        try {
          return await client.$transaction(
            (tx: Prisma.TransactionClient) =>
              fn({
                query: <T extends object>(
                  sql: string,
                  values: unknown[] = [],
                ) => tx.$queryRawUnsafe<T[]>(sql, ...values),
                transaction: () => {
                  throw new Error('NESTED_TRANSACTION_REJECTED');
                },
              }),
            { isolationLevel: 'Serializable', timeout: 15000 },
          );
        } catch (error) {
          const e = error as { code?: string; meta?: { code?: string } };
          if (
            !(
              e.code === 'P2034' ||
              (e.code === 'P2010' &&
                ['40001', '40P01'].includes(e.meta?.code ?? ''))
            ) ||
            attempt === 2
          ) {
            const code = /^P\d{4}$/.test(e.code ?? '') ? e.code : 'DOMAIN';
            const sql = /^[0-9A-Z]{5}$/.test(e.meta?.code ?? '')
              ? e.meta!.code
              : '';
            throw new Error('TRANSACTION_RETRY_REQUIRED:' + code + ':' + sql);
          }
        }
      throw new Error('TRANSACTION_RETRY_REQUIRED');
    },
  };
}
export function identifier(value: string) {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(value))
    throw new Error('INVALID_SERVER_IDENTIFIER');
  return '"' + value + '"';
}
