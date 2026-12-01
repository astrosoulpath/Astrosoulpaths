import {
  CustomerKundliInterpretationService,
  interpretationFactsHash,
  mergePersonalInterpretations,
} from './customer-kundli-interpretation.service';
import type { PrismaService } from '../../infrastructure/prisma/prisma.service';
import type { CustomerPersonalKundliService } from './customer-personal-kundli.service';
import type { KundliAiService, KundliAiAnalysis } from './kundli-ai.service';

const narrative =
  'UNIT TEST ONLY. This text tests storage and is never returned by a real provider.';
const analysis = Object.fromEntries(
  [
    'character',
    'career',
    'finance',
    'marriage',
    'health',
    'd1Explanation',
    'd9Explanation',
    'transit',
  ].map((k) => [k, narrative]),
);
const complete = {
  ...analysis,
  remedies: ['UNIT TEST ONLY'],
  dashaDisplay: {},
} as KundliAiAnalysis;
function harness() {
  let report: Record<string, unknown> = {
    provider: 'local-vedic',
    language: 'en',
    input: { dob: '2000-01-01' },
    analysis: {},
  };
  const read = jest.fn(async () => ({
    userId: 'owner',
    kundli: { id: 'chart' },
    report: JSON.parse(JSON.stringify(report)),
  }));
  const update = jest.fn(
    async (args: { data: { vedic: Record<string, unknown> } }) => {
      report = args.data.vedic;
    },
  );
  const tx = {
    $executeRawUnsafe: jest.fn(),
    $queryRaw: jest.fn(),
    user: {
      findUnique: jest.fn(async () => ({ isActive: true, isBlocked: false })),
    },
    kundliData: {
      findUnique: jest.fn(async () => ({ vedic: report })),
      update,
    },
  };
  let queue = Promise.resolve();
  const prisma = {
    ...tx,
    $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => {
      const next = queue.then(() => fn(tx));
      queue = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    }),
  };
  const ai = { generateAnalysis: jest.fn(async () => complete) };
  const service = new CustomerKundliInterpretationService(
    prisma as unknown as PrismaService,
    { read } as unknown as CustomerPersonalKundliService,
    ai as unknown as KundliAiService,
  );
  function approve() {
    Object.assign(process.env, {
      CUSTOMER_PERSONAL_INTERPRETATIONS_ENABLED: 'true',
      CUSTOMER_PERSONAL_INTERPRETATION_APPROVED_REPORT: 'saved',
      CUSTOMER_PERSONAL_INTERPRETATION_APPROVED_FACTS:
        interpretationFactsHash(report),
      CUSTOMER_PERSONAL_INTERPRETATION_APPROVED_MODEL: 'unit-model',
      CUSTOMER_PERSONAL_INTERPRETATION_EXPIRES_AT: new Date(
        Date.now() + 60000,
      ).toISOString(),
      OPENAI_MODEL: 'unit-model',
    });
  }
  return {
    service,
    read,
    update,
    tx,
    ai,
    approve,
    get: () => report,
    set: (r: Record<string, unknown>) => {
      report = r;
    },
  };
}
describe('owned personal interpretation completion', () => {
  const before = { ...process.env };
  afterEach(() => {
    process.env = { ...before };
  });
  it('requires explicit consent before any access or AI', async () => {
    const h = harness();
    await expect(h.service.complete('owner', 'saved', false)).rejects.toThrow();
    expect(h.read).not.toHaveBeenCalled();
    expect(h.ai.generateAnalysis).not.toHaveBeenCalled();
  });
  it('propagates ownership denial without AI', async () => {
    const h = harness();
    h.read.mockRejectedValueOnce(new Error('DENIED'));
    await expect(h.service.complete('other', 'saved', true)).rejects.toThrow(
      'DENIED',
    );
    expect(h.ai.generateAnalysis).not.toHaveBeenCalled();
  });
  it('is disabled by default without writes or AI', async () => {
    const h = harness();
    delete process.env.CUSTOMER_PERSONAL_INTERPRETATIONS_ENABLED;
    expect(await h.service.complete('owner', 'saved', true)).toEqual({
      status: 'APPROVAL_REQUIRED',
    });
    expect(h.update).not.toHaveBeenCalled();
    expect(h.ai.generateAnalysis).not.toHaveBeenCalled();
  });
  it('rejects expired approval without AI', async () => {
    const h = harness();
    h.approve();
    process.env.CUSTOMER_PERSONAL_INTERPRETATION_EXPIRES_AT = '2000-01-01';
    await h.service.complete('owner', 'saved', true);
    expect(h.ai.generateAnalysis).not.toHaveBeenCalled();
  });
  it('rejects approval for a different report', async () => {
    const h = harness();
    h.approve();
    await h.service.complete('owner', 'different', true);
    expect(h.ai.generateAnalysis).not.toHaveBeenCalled();
  });
  it('rechecks active account before reservation', async () => {
    const h = harness();
    h.approve();
    h.tx.user.findUnique.mockResolvedValueOnce({
      isActive: false,
      isBlocked: false,
    });
    await expect(h.service.complete('owner', 'saved', true)).rejects.toThrow();
    expect(h.ai.generateAnalysis).not.toHaveBeenCalled();
  });
  it('stores guidance without changing chart facts and reuses it', async () => {
    const h = harness();
    h.approve();
    const hash = interpretationFactsHash(h.get());
    expect(await h.service.complete('owner', 'saved', true)).toEqual({
      status: 'READY',
    });
    expect(interpretationFactsHash(h.get())).toBe(hash);
    expect(await h.service.complete('owner', 'saved', true)).toEqual({
      status: 'READY',
    });
    expect(h.ai.generateAnalysis).toHaveBeenCalledTimes(1);
    expect(await h.service.status('owner', 'saved')).toEqual({
      status: 'READY',
      canComplete: false,
    });
  });
  it('deduplicates concurrent requests', async () => {
    const h = harness();
    h.approve();
    let finish!: (v: KundliAiAnalysis) => void;
    h.ai.generateAnalysis.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const a = h.service.complete('owner', 'saved', true);
    while (!finish) await new Promise((resolve) => setTimeout(resolve, 1));
    expect(await h.service.complete('owner', 'saved', true)).toEqual({
      status: 'IN_PROGRESS',
    });
    finish(complete);
    await a;
    expect(h.ai.generateAnalysis).toHaveBeenCalledTimes(1);
  });
  it('retains an uncertain failed attempt and never retries automatically', async () => {
    const h = harness();
    h.approve();
    h.ai.generateAnalysis.mockRejectedValueOnce(new Error('TIMEOUT'));
    await expect(h.service.complete('owner', 'saved', true)).rejects.toThrow(
      'contact support',
    );
    expect(await h.service.complete('owner', 'saved', true)).toEqual({
      status: 'REVIEW_REQUIRED',
    });
    expect(h.ai.generateAnalysis).toHaveBeenCalledTimes(1);
  });
  it('does not overwrite existing narratives and fills empty remedies', () => {
    const merged = mergePersonalInterpretations(
      { character: 'Existing authorized narrative', remedies: [] },
      complete,
    );
    expect(merged.character).toBe('Existing authorized narrative');
    expect(merged.remedies).toEqual(complete.remedies);
  });
  it('rejects incomplete interpretations instead of saving placeholders', () => {
    expect(() =>
      mergePersonalInterpretations({}, { ...complete, career: '' }),
    ).toThrow();
  });
  it('requires review for an incomplete previously succeeded attempt', async () => {
    const h = harness();
    h.approve();
    h.set({
      ...h.get(),
      personalInterpretationRequest: { status: 'SUCCEEDED' },
    });
    expect(await h.service.status('owner', 'saved')).toEqual({
      status: 'REVIEW_REQUIRED',
      canComplete: false,
    });
  });
});
