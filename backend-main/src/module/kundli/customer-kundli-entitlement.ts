import type { Prisma } from '@prisma/client';
import { ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';

/** A successful canonical customer's first report is immutable. No client quota. */
export async function withCustomerKundliEntitlement<T>(
  prisma: PrismaService,
  userId: string,
  generate: (transaction: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(
    async (transaction) => {
      // Transaction-scoped lock works across devices, providers and server processes.
      // Hash collisions only serialize unrelated requests; they cannot share reports.
      await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 11929))::text`;
      const existing = await transaction.$queryRaw<Array<{ response: T }>>`
      SELECT response FROM public."CustomerFreeKundli" WHERE "userId" = ${userId}`;
      if (existing.length) return existing[0].response;
      // A chart cache/hash, paid order or professional saved record is not proof
      // that this customer's historical free allowance was unused.
      const eligible = await transaction.$queryRaw<Array<{ eligible: number }>>`
        SELECT 1 AS eligible FROM public."User" u
        CROSS JOIN public."CustomerFreeKundliCutover" policy
        WHERE u.id = ${userId} AND policy.id = true
          AND (u."createdAt" > policy."cutoverAt" OR EXISTS (
            SELECT 1 FROM public."CustomerFreeKundliEligibility" evidence
            WHERE evidence."userId" = u.id AND evidence.decision = 'VERIFIED_UNUSED'
          ))`;
      if (!eligible.length) {
        throw new ConflictException({
          code: 'CUSTOMER_KUNDLI_HISTORY_REVIEW_REQUIRED',
          message:
            'Your earlier Kundli history needs verification before another generation. Your existing authorized reports remain available.',
        });
      }

      const response = await generate(transaction);
      // A throw or crash before commit leaves the allowance unused. The unique
      // canonical identity also guards against non-cooperating duplicate inserts.
      await transaction.$executeRaw`
      INSERT INTO public."CustomerFreeKundli" ("userId", response)
      VALUES (${userId}, ${JSON.stringify(response)}::jsonb)`;
      return response;
    },
    { maxWait: 5000, timeout: 60000 },
  );
}
