import { withCustomerKundliEntitlement } from './customer-kundli-entitlement';

describe('canonical customer free Kundli persistence', () => {
  function setup(existing: unknown[] = []) {
    const tx = {
      $queryRaw: jest
        .fn()
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce([{ eligible: 1 }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
    };
    const prisma = {
      $transaction: jest.fn(
        (callback: (value: typeof tx) => Promise<unknown>) => callback(tx),
      ),
    };
    return { tx, prisma: prisma as never, transaction: prisma.$transaction };
  }
  it('returns the stored first report without recalculation', async () => {
    const { prisma, tx } = setup([{ response: { kundli: { id: 'first' } } }]);
    const generate = jest.fn();
    expect(
      await withCustomerKundliEntitlement(prisma, 'canonical', generate),
    ).toEqual({ kundli: { id: 'first' } });
    expect(generate).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });
  it('persists a successful response inside the transaction', async () => {
    const { prisma, tx, transaction } = setup();
    const response = { kundli: { id: 'first' } };
    expect(
      await withCustomerKundliEntitlement(prisma, 'canonical', () =>
        Promise.resolve(response),
      ),
    ).toBe(response);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith(expect.any(Function), {
      maxWait: 5000,
      timeout: 60000,
    });
  });
  it('does not assume a legacy allowance is unused', async () => {
    const { prisma, tx } = setup();
    tx.$queryRaw
      .mockReset()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    const generate = jest.fn();
    await expect(
      withCustomerKundliEntitlement(prisma, 'legacy', generate),
    ).rejects.toMatchObject({
      response: { code: 'CUSTOMER_KUNDLI_HISTORY_REVIEW_REQUIRED' },
    });
    expect(generate).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });
  it('does not persist on provider failure', async () => {
    const { prisma, tx } = setup();
    await expect(
      withCustomerKundliEntitlement(prisma, 'canonical', () =>
        Promise.reject(Error('generation failed')),
      ),
    ).rejects.toThrow('generation failed');
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });
  it('fails closed on missing storage or permission rather than falling back to unlimited generation', async () => {
    const { prisma, tx } = setup();
    tx.$queryRaw.mockReset().mockRejectedValue(Error('storage unavailable'));
    const generate = jest.fn();
    await expect(
      withCustomerKundliEntitlement(prisma, 'canonical', generate),
    ).rejects.toThrow('storage unavailable');
    expect(generate).not.toHaveBeenCalled();
  });
});
