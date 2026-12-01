const mockCreate = jest.fn();
const mockConstructor = jest.fn();
jest.mock('openai', () => ({
  __esModule: true,
  default: class OfflineOpenAI {
    responses = { create: mockCreate };
    constructor(options: unknown) {
      mockConstructor(options);
    }
  },
}));
import { KundliAiService } from './kundli-ai.service';
import type { KundliReport } from './types/kundli-report.type';
describe('bounded interpretation adapter without external network', () => {
  const env = { ...process.env };
  beforeEach(() => {
    jest.clearAllMocks();
    process.env.OPENAI_API_KEY = 'OFFLINE_UNIT_TEST';
    process.env.OPENAI_MODEL = 'unit-model';
  });
  afterEach(() => {
    process.env = { ...env };
  });
  it('makes one bounded call with storage disabled and reports usage', async () => {
    mockCreate.mockResolvedValueOnce({
      status: 'completed',
      model: 'unit-model',
      output_text: JSON.stringify({ character: 'UNIT TEST ONLY' }),
      usage: { input_tokens: 12, output_tokens: 3, total_tokens: 15 },
    });
    const usage = jest.fn();
    await new KundliAiService().generateAnalysis({} as KundliReport, 'en', {
      singleAttempt: true,
      onUsage: usage,
    });
    expect(mockCreate).toHaveBeenCalledTimes(1);
    expect(mockConstructor).toHaveBeenCalledWith({
      apiKey: 'OFFLINE_UNIT_TEST',
      maxRetries: 0,
      timeout: 120000,
    });
    expect(mockCreate.mock.calls[0][0]).toMatchObject({
      store: false,
      max_output_tokens: 2200,
      service_tier: 'default',
      reasoning: { effort: 'none' },
    });
    expect(usage).toHaveBeenCalledWith({
      model: 'unit-model',
      inputTokens: 12,
      outputTokens: 3,
      totalTokens: 15,
    });
  });
  it('does not retry an incomplete response', async () => {
    mockCreate.mockResolvedValueOnce({ status: 'incomplete' });
    await expect(
      new KundliAiService().generateAnalysis({} as KundliReport, 'en', {
        singleAttempt: true,
      }),
    ).rejects.toThrow();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
  it('does not retry a provider failure', async () => {
    mockCreate.mockRejectedValueOnce(new Error('OFFLINE_FAILURE'));
    await expect(
      new KundliAiService().generateAnalysis({} as KundliReport, 'en', {
        singleAttempt: true,
      }),
    ).rejects.toThrow();
    expect(mockCreate).toHaveBeenCalledTimes(1);
  });
  it('does not send input beyond the serializer limit', async () => {
    await expect(
      new KundliAiService().generateAnalysis(
        {
          planetaryPositions: [{ value: 'X'.repeat(100000) }],
        } as unknown as KundliReport,
        'en',
        { singleAttempt: true },
      ),
    ).rejects.toThrow();
    expect(mockCreate).not.toHaveBeenCalled();
  });
});
