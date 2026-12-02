import { Module } from '@nestjs/common';
import { LlmService } from './application/llm.service.js';
import { ModelRouterService } from './application/model-router.service.js';
import { FallbackService } from './application/fallback.service.js';
import { RetryService } from './application/resilience/retry.service.js';
import { CircuitBreakerService } from './application/resilience/circuit-breaker.service.js';
import { RateLimiterService } from './application/resilience/rate-limiter.service.js';
import { TimeoutService } from './application/resilience/timeout.service.js';
import { LlmController } from './presentation/llm.controller.js';

@Module({
  controllers: [LlmController],
  providers: [
    LlmService,
    ModelRouterService,
    FallbackService,
    RetryService,
    CircuitBreakerService,
    RateLimiterService,
    TimeoutService,
  ],
  exports: [LlmService],
})
export class LlmModule {}
