import type { Prisma } from '@prisma/client';
const storedJson = (value: string): Prisma.InputJsonValue =>
  JSON.parse(value) as Prisma.InputJsonValue;
import { sameStoredChartValue } from './kundli-stored-analysis';
import {
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { CustomerPersonalKundliService } from './customer-personal-kundli.service';
import {
  KundliAiService,
  type KundliAiAnalysis,
  type KundliAnalysisUsage,
} from './kundli-ai.service';
import type { KundliReport } from './types/kundli-report.type';

type RecordValue = Record<string, unknown>;
const object = (v: unknown): RecordValue =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as RecordValue) : {};
const textFields = [
  'character',
  'career',
  'finance',
  'marriage',
  'health',
  'd1Explanation',
  'd9Explanation',
  'transit',
] as const;
export function hasPersonalInterpretations(value: unknown) {
  const a = object(value);
  return (
    textFields
      .slice(0, 7)
      .every((k) => typeof a[k] === 'string' && a[k].trim().length > 0) &&
    Array.isArray(a.remedies) &&
    a.remedies.length > 0
  );
}
function stable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
}
function sameFacts(a: unknown, b: unknown) {
  const left = object(a),
    right = object(b);
  return [
    'provider',
    'language',
    'input',
    'charts',
    'birthChart',
    'navamsaChart',
    'planetaryPositions',
    'ascendant',
    'dasha',
    'panchang',
    'yogas',
    'dosha',
    'extended',
    'transit',
    'kp',
    'houses',
    'shadbala',
    'ashtakavarga',
    'metadata',
    'generatedAt',
  ].every((k) => sameStoredChartValue(left[k] ?? null, right[k] ?? null));
}
export function interpretationFactsHash(report: unknown) {
  const r = object(report);
  const facts = Object.fromEntries(
    [
      'provider',
      'language',
      'input',
      'birthChart',
      'navamsaChart',
      'planetaryPositions',
      'ascendant',
      'dasha',
      'panchang',
      'yogas',
      'dosha',
      'extended',
      'transit',
      'kp',
      'houses',
      'shadbala',
      'ashtakavarga',
      'metadata',
      'generatedAt',
    ].map((k) => [k, r[k] ?? null]),
  );
  return createHash('sha256').update(stable(facts)).digest('hex');
}
export function mergePersonalInterpretations(
  existing: unknown,
  incoming: KundliAiAnalysis,
) {
  for (const key of textFields)
    if (typeof incoming[key] !== 'string' || incoming[key].trim().length < 40)
      throw new ServiceUnavailableException('Detailed guidance was incomplete');
  if (
    !Array.isArray(incoming.remedies) ||
    !incoming.remedies.length ||
    incoming.remedies.some((v) => typeof v !== 'string' || !v.trim())
  )
    throw new ServiceUnavailableException('Remedy guidance was incomplete');
  const original = object(existing),
    merged = { ...original };
  for (const key of [...textFields, 'remedies', 'dashaDisplay']) {
    const current = original[key];
    if (
      current == null ||
      (typeof current === 'string' && !current.trim()) ||
      (Array.isArray(current) && !current.length)
    )
      merged[key] = incoming[key];
  }
  return merged;
}

@Injectable()
export class CustomerKundliInterpretationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly personal: CustomerPersonalKundliService,
    private readonly ai: KundliAiService,
  ) {}

  private approval(reportId: string, factsHash: string) {
    const model = process.env.OPENAI_MODEL?.trim() || 'gpt-5.6';
    const valid =
      process.env.CUSTOMER_PERSONAL_INTERPRETATIONS_ENABLED === 'true' &&
      process.env.CUSTOMER_PERSONAL_INTERPRETATION_APPROVED_REPORT ===
        reportId &&
      process.env.CUSTOMER_PERSONAL_INTERPRETATION_APPROVED_FACTS ===
        factsHash &&
      process.env.CUSTOMER_PERSONAL_INTERPRETATION_APPROVED_MODEL === model &&
      Number.isFinite(
        Date.parse(
          process.env.CUSTOMER_PERSONAL_INTERPRETATION_EXPIRES_AT || '',
        ),
      ) &&
      Date.now() <
        Date.parse(
          process.env.CUSTOMER_PERSONAL_INTERPRETATION_EXPIRES_AT || '',
        );
    return { valid, model };
  }

  async status(subject: string, reportId: string) {
    const owned = await this.personal.read(subject, reportId);
    if (hasPersonalInterpretations(owned.report.analysis))
      return { status: 'READY', canComplete: false };
    const cache = await this.prisma.kundliData.findUnique({
      where: {
        kundliId_lang: {
          kundliId: owned.kundli.id,
          lang: String(owned.report.language),
        },
      },
      select: { vedic: true },
    });
    const cached = object(cache?.vedic);
    if (!sameFacts(cached, owned.report))
      throw new ConflictException(
        'Your chart changed. Reopen the saved report.',
      );
    const attempt = object(cached.personalInterpretationRequest);
    if (attempt.status === 'STARTED')
      return { status: 'IN_PROGRESS', canComplete: false };
    if (attempt.status)
      return { status: 'REVIEW_REQUIRED', canComplete: false };
    const approved = this.approval(
      reportId,
      interpretationFactsHash(owned.report),
    );
    return {
      status: approved.valid ? 'AVAILABLE' : 'APPROVAL_REQUIRED',
      canComplete: approved.valid,
    };
  }

  async complete(subject: string, reportId: string, accepted: boolean) {
    if (accepted !== true)
      throw new ConflictException(
        'Confirm use of your chart for detailed guidance',
      );
    const owned = await this.personal.read(subject, reportId);
    const factsHash = interpretationFactsHash(owned.report),
      lang = String(owned.report.language),
      requestId = randomUUID();
    const reservation = await this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe("SET LOCAL lock_timeout='5000ms'");
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owned.kundli.id}, 11932))::text`;
        const account = await tx.user.findUnique({
          where: { id: owned.userId },
          select: { isActive: true, isBlocked: true },
        });
        if (!account?.isActive || account.isBlocked)
          throw new ConflictException('Customer access changed');
        const cache = await tx.kundliData.findUnique({
          where: { kundliId_lang: { kundliId: owned.kundli.id, lang } },
          select: { vedic: true },
        });
        const report = object(cache?.vedic);
        if (
          report.provider !== 'local-vedic' ||
          !sameFacts(report, owned.report)
        )
          throw new ConflictException(
            'Your chart changed. Reopen the saved report.',
          );
        if (hasPersonalInterpretations(report.analysis))
          return { call: false, status: 'READY' };
        const prior = object(report.personalInterpretationRequest);
        // No automatic retry after timeout, restart, provider failure or uncertain delivery.
        if (prior.status)
          return {
            call: false,
            status:
              prior.status === 'STARTED' ? 'IN_PROGRESS' : 'REVIEW_REQUIRED',
          };
        const approval = this.approval(reportId, factsHash);
        if (!approval.valid)
          return { call: false, status: 'APPROVAL_REQUIRED' };
        await tx.kundliData.update({
          where: { kundliId_lang: { kundliId: owned.kundli.id, lang } },
          data: {
            vedic: storedJson(
              JSON.stringify({
                ...report,
                personalInterpretationRequest: {
                  status: 'STARTED',
                  requestId,
                  startedAt: new Date().toISOString(),
                  factsHash,
                  model: approval.model,
                },
              }),
            ),
          },
        });
        return { call: true, status: 'IN_PROGRESS', report };
      },
      { maxWait: 5000, timeout: 15000 },
    );
    if (!reservation.call) return { status: reservation.status };

    let usage: KundliAnalysisUsage | undefined;
    try {
      const analysis = await this.ai.generateAnalysis(
        owned.report as unknown as KundliReport,
        lang,
        {
          singleAttempt: true,
          onUsage: (value) => {
            usage = value;
          },
        },
      );
      await this.prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owned.kundli.id}, 11932))::text`;
          const cache = await tx.kundliData.findUnique({
            where: { kundliId_lang: { kundliId: owned.kundli.id, lang } },
            select: { vedic: true },
          });
          const report = object(cache?.vedic),
            attempt = object(report.personalInterpretationRequest);
          if (
            !sameFacts(report, owned.report) ||
            attempt.requestId !== requestId
          )
            throw new ConflictException('Chart verification changed');
          const merged = mergePersonalInterpretations(
            report.analysis,
            analysis,
          );
          await tx.kundliData.update({
            where: { kundliId_lang: { kundliId: owned.kundli.id, lang } },
            data: {
              vedic: storedJson(
                JSON.stringify({
                  ...report,
                  analysis: merged,
                  personalInterpretationRequest: {
                    ...attempt,
                    status: 'SUCCEEDED',
                    completedAt: new Date().toISOString(),
                    usage,
                  },
                }),
              ),
            },
          });
        },
        { maxWait: 5000, timeout: 15000 },
      );
      return { status: 'READY' };
    } catch (error: unknown) {
      // Durable reservation stays consumed even if saving the failure fails.
      await this.prisma
        .$transaction(
          async (tx) => {
            await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owned.kundli.id}, 11932))::text`;
            const cache = await tx.kundliData.findUnique({
              where: { kundliId_lang: { kundliId: owned.kundli.id, lang } },
              select: { vedic: true },
            });
            const report = object(cache?.vedic),
              attempt = object(report.personalInterpretationRequest);
            if (
              attempt.requestId === requestId &&
              attempt.status === 'STARTED' &&
              sameFacts(report, owned.report)
            )
              await tx.kundliData.update({
                where: { kundliId_lang: { kundliId: owned.kundli.id, lang } },
                data: {
                  vedic: storedJson(
                    JSON.stringify({
                      ...report,
                      personalInterpretationRequest: {
                        ...attempt,
                        status: 'REVIEW_REQUIRED',
                        failedAt: new Date().toISOString(),
                        reason:
                          error instanceof Error
                            ? error.constructor.name
                            : 'UnknownFailure',
                        usage,
                      },
                    }),
                  ),
                },
              });
          },
          { maxWait: 5000, timeout: 15000 },
        )
        .catch(() => undefined);
      throw new ServiceUnavailableException(
        'Your detailed guidance could not be completed. Please contact support before trying again.',
      );
    }
  }
}
