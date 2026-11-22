import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
// Source checks are not a claim that archived rehearsal output verifies every future schema.
describe('portable fresh migration source integrity', () => {
  const root = path.resolve(__dirname, '../../../..');
  const manifest = JSON.parse(
    fs.readFileSync(
      path.join(
        root,
        'review/payments/fresh-prisma-release-manifest.review.json',
      ),
      'utf8',
    ),
  ) as { schemaSha256: string; files: { migration: string; sha256: string }[] };
  const hash = (file: string) =>
    createHash('sha256')
      .update(fs.readFileSync(path.join(root, file)))
      .digest('hex');
  const contract = JSON.parse(
    fs.readFileSync(
      path.join(root, 'deploy/render/PRISMA-RUNTIME-MIGRATION-CONTRACT.json'),
      'utf8',
    ),
  ) as {
    runtimeSchemaPath: string;
    runtimeSchemaSha256: string;
    migrationSchemaPath: string;
    migrationSchemaSha256: string;
  };
  const read = (file: string) =>
    fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
  const operatorLine = '  directUrl = env("DIRECT_URL")\n';
  it('pins separate runtime and migration schemas without exposing owner credentials to runtime', () => {
    expect(hash(contract.runtimeSchemaPath)).toBe(contract.runtimeSchemaSha256);
    expect(hash(contract.migrationSchemaPath)).toBe(
      contract.migrationSchemaSha256,
    );
    expect(contract.migrationSchemaSha256).toBe(manifest.schemaSha256);
    const runtime = read(contract.runtimeSchemaPath),
      operator = read(contract.migrationSchemaPath);
    expect(runtime).not.toContain('DIRECT_URL');
    expect(operator.split(operatorLine)).toHaveLength(2);
    expect(operator.replace(operatorLine, '')).toBe(runtime);
  });
  it('does not normalize away datamodel changes or multiple operator URL lines', () => {
    const runtime = read(contract.runtimeSchemaPath),
      operator = read(contract.migrationSchemaPath);
    expect(
      (operator + '\nmodel UnexpectedSchemaDrift { id String @id }').replace(
        operatorLine,
        '',
      ),
    ).not.toBe(runtime);
    expect((operatorLine + operator).split(operatorLine)).not.toHaveLength(2);
  });
  it.each(manifest.files as { migration: string; sha256: string }[])(
    'pins prepared migration $migration',
    (entry) => {
      expect(
        hash(
          'review/payments/fresh-production-prisma/migrations/' +
            entry.migration +
            '/migration.sql',
        ),
      ).toBe(entry.sha256);
    },
  );
  it('retains payment/refund SQL protections', () => {
    const sql = fs.readFileSync(
      path.join(
        root,
        'review/payments/fresh-production-prisma/migrations/20261027000200_fresh_sql_protections/migration.sql',
      ),
      'utf8',
    );
    expect(sql).toContain('payment_orders');
    expect(sql).toContain('wallet_ledger');
    const guards = fs.readFileSync(
      path.join(
        root,
        'review/payments/fresh-production-prisma/migrations/20261027000400_product_refund_reservation_guards/migration.sql',
      ),
      'utf8',
    );
    expect(guards).toContain('wallet_ledger_single_principal_refund');
  });
});
