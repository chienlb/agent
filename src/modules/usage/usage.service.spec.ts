import { HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { UsageService } from './usage.service.js';

describe('UsageService', () => {
  const transactionClient = {
    $queryRaw: vi.fn(),
    chatUsage: {
      count: vi.fn(),
      create: vi.fn(),
    },
  };
  const prisma = {
    $transaction: vi.fn(
      async (callback: (tx: typeof transactionClient) => Promise<unknown>) =>
        callback(transactionClient),
    ),
    chatUsage: {
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
  };
  const config = { get: vi.fn().mockReturnValue(2) };
  const service = new UsageService(
    prisma as unknown as PrismaService,
    config as unknown as ConfigService,
  );

  beforeEach(() => {
    vi.clearAllMocks();
    transactionClient.$queryRaw.mockResolvedValue([{ id: 'user-id' }]);
    transactionClient.chatUsage.count.mockResolvedValue(1);
    transactionClient.chatUsage.create.mockResolvedValue({ id: 'usage-id' });
    prisma.chatUsage.updateMany.mockResolvedValue({ count: 1 });
    prisma.chatUsage.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(async (callback) =>
      callback(transactionClient),
    );
  });

  it('reserves one monthly request while holding the user row lock', async () => {
    await expect(service.reserveRequest('user-id')).resolves.toBe('usage-id');

    expect(transactionClient.$queryRaw).toHaveBeenCalledTimes(1);
    expect(transactionClient.chatUsage.count).toHaveBeenCalledWith({
      where: {
        userId: 'user-id',
        createdAt: {
          gte: expect.any(Date),
          lt: expect.any(Date),
        },
      },
    });
    expect(transactionClient.chatUsage.create).toHaveBeenCalledWith({
      data: { userId: 'user-id' },
      select: { id: true },
    });
  });

  it('rejects a request when the monthly quota is exhausted', async () => {
    transactionClient.chatUsage.count.mockResolvedValue(2);

    let thrown: unknown;
    try {
      await service.reserveRequest('user-id');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(HttpException);
    if (thrown instanceof HttpException) {
      expect(thrown.getStatus()).toBe(429);
    }
    expect(transactionClient.chatUsage.create).not.toHaveBeenCalled();
  });

  it('records provider usage and an estimated cost', async () => {
    await service.completeRequest(
      'user-id',
      'usage-id',
      'openai',
      'gpt-5.4-mini',
      {
        inputTokens: 1000,
        outputTokens: 500,
        totalTokens: 1500,
      },
    );

    expect(prisma.chatUsage.updateMany).toHaveBeenCalledWith({
      where: { id: 'usage-id', userId: 'user-id', status: 'PENDING' },
      data: expect.objectContaining({
        status: 'COMPLETED',
        provider: 'openai',
        model: 'gpt-5.4-mini',
        inputTokens: 1000,
        outputTokens: 500,
        totalTokens: 1500,
        estimatedCostUsd: '0.0030000000',
        completedAt: expect.any(Date),
      }),
    });
  });

  it('returns a current-month summary without exposing usage rows', async () => {
    prisma.chatUsage.findMany.mockResolvedValue([
      {
        provider: 'openai',
        model: 'gpt-5.4-mini',
        status: 'COMPLETED',
        inputTokens: 12,
        outputTokens: 8,
        totalTokens: 20,
        estimatedCostUsd: '0.0000450000',
      },
      {
        provider: null,
        model: null,
        status: 'FAILED',
        inputTokens: null,
        outputTokens: null,
        totalTokens: null,
        estimatedCostUsd: null,
      },
    ]);

    await expect(service.getCurrentMonth('user-id')).resolves.toMatchObject({
      requests: { used: 2, limit: 2, remaining: 0, completed: 1, failed: 1 },
      tokens: { input: 12, output: 8, total: 20, reportedRequests: 1 },
      estimatedCostUsd: 0.000045,
    });
    expect(prisma.chatUsage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'user-id',
          createdAt: { gte: expect.any(Date), lt: expect.any(Date) },
        },
      }),
    );
  });

  it('fails explicitly when a usage reservation cannot be finalized', async () => {
    prisma.chatUsage.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.completeRequest(
        'user-id',
        'missing',
        'openai',
        'gpt-5.4-mini',
        null,
      ),
    ).rejects.toThrow('Could not record completed chat usage');
  });
});
