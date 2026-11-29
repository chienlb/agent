import { Injectable } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { AgentFunction } from '@nestjs/ai';
import { z } from 'zod';

@Injectable()
export class ClockTool {
  @Public()
  @AgentFunction({
    name: 'current_time',
    description: 'Get the current date and time in UTC.',
    inputSchema: z.object({}),
  })
  currentTime() {
    return { utc: new Date().toISOString() };
  }
}
