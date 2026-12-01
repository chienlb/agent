import {
  Injectable,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { agentModels } from '../../ai/llm/application/agent-models.js';
import type { ProviderTokenUsage } from '../../ai/llm/application/llm.service.js';
import type { LlmProvider } from '../../ai/llm/application/providers.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

const requestSelect = {
  id: true,
} as const;

const usageSelect = {
  provider: true,
  model: true,
  status: true,
  inputTokens: true,
  outputTokens: true,
  totalTokens: true,
  estimatedCostUsd: true,
} as const;

@Injectable()
export class UsageService {
  private readonly logger = new Logger(UsageService.name);
  private readonly monthlyRequestLimit: number;

  constructor(
    private readonly prisma: PrismaService,
    config: ConfigService,
  ) {
    this.monthlyRequestLimit =
      config.get<number>('CHAT_MONTHLY_REQUEST_LIMIT') ?? 100;
  }

  async reserveRequest(userId: string): Promise<string> {
    const { start, end } = currentUtcMonth();
    return this.prisma.$transaction(async (tx) => {
      const users = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "User" WHERE "id" = ${userId}::uuid FOR UPDATE
      `;
      if (users.length === 0) {
        throw new NotFoundException('User not found');
      }

      const used = await tx.chatUsage.count({
        where: {
          userId,
          createdAt: { gte: start, lt: end },
        },
      });
      if (used >= this.monthlyRequestLimit) {
        throw new HttpException(
          `Monthly chat request limit reached (${this.monthlyRequestLimit})`,
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      const reservation = await tx.chatUsage.create({
        data: { userId },
        select: requestSelect,
      });
      return reservation.id;
    });
  }

  async completeRequest(
    userId: string,
    requestId: string,
    provider: LlmProvider,
    model: string,
    usage: ProviderTokenUsage | null,
  ): Promise<void> {
    const cost = usage ? estimateCost(provider, model, usage) : null;
    const updated = await this.prisma.chatUsage.updateMany({
      where: { id: requestId, userId, status: 'PENDING' },
      data: {
        status: 'COMPLETED',
        provider,
        model,
        inputTokens: usage?.inputTokens ?? null,
        outputTokens: usage?.outputTokens ?? null,
        totalTokens: usage?.totalTokens ?? null,
        estimatedCostUsd: cost,
        completedAt: new Date(),
      },
    });
    if (updated.count !== 1) {
      throw new Error('Could not record completed chat usage');
    }
  }

  async failRequest(userId: string, requestId: string): Promise<void> {
    const updated = await this.prisma.chatUsage.updateMany({
      where: { id: requestId, userId, status: 'PENDING' },
      data: { status: 'FAILED', completedAt: new Date() },
    });
    if (updated.count !== 1) {
      this.logger.error(
        `Could not mark chat usage request ${requestId} failed`,
      );
    }
  }

  async getCurrentMonth(userId: string) {
    const { start, end } = currentUtcMonth();
    const requests = await this.prisma.chatUsage.findMany({
      where: { userId, createdAt: { gte: start, lt: end } },
      select: usageSelect,
    });
    const reported = requests.filter((request) => request.totalTokens !== null);
    const allReportedCostsKnown = reported.every(
      (request) => request.estimatedCostUsd !== null,
    );
    const estimatedCostUsd = requests.reduce(
      (total, request) =>
        total + Number(request.estimatedCostUsd?.toString() ?? 0),
      0,
    );
    const used = requests.length;

    return {
      period: { start: start.toISOString(), end: end.toISOString() },
      requests: {
        used,
        limit: this.monthlyRequestLimit,
        remaining: Math.max(0, this.monthlyRequestLimit - used),
        completed: requests.filter((request) => request.status === 'COMPLETED')
          .length,
        failed: requests.filter((request) => request.status === 'FAILED')
          .length,
      },
      tokens: {
        input: sumKnown(requests.map((request) => request.inputTokens)),
        output: sumKnown(requests.map((request) => request.outputTokens)),
        total: sumKnown(requests.map((request) => request.totalTokens)),
        reportedRequests: reported.length,
      },
      estimatedCostUsd:
        reported.length > 0 && allReportedCostsKnown
          ? Number(estimatedCostUsd.toFixed(10))
          : null,
    };
  }
}

function currentUtcMonth(now = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const end = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1),
  );
  return { start, end };
}

function sumKnown(values: (number | null)[]): number {
  return values.reduce<number>((total, value) => total + (value ?? 0), 0);
}

function estimateCost(
  provider: LlmProvider,
  model: string,
  usage: ProviderTokenUsage,
): string | null {
  if (provider === 'you') return null;
  const rates = agentModels[provider].find((item) => item.id === model);
  if (!rates) return null;
  const cost =
    (usage.inputTokens * rates.input + usage.outputTokens * rates.output) /
    1_000_000;
  return cost.toFixed(10);
}
