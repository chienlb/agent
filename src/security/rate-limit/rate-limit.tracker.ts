import type { ThrottlerGetTrackerFunction } from '@nestjs/throttler';

export const rateLimitTracker: ThrottlerGetTrackerFunction = (req) => {
  const user = req.user as { id?: string } | undefined;
  return user?.id ? `user:${user.id}` : `ip:${req.ip ?? ''}`;
};
