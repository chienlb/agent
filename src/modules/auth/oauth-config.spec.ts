import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { getFrontendUrl } from './oauth-config.js';

describe('getFrontendUrl', () => {
  it('uses the configured frontend origin', () => {
    const config = new ConfigService({
      FRONTEND_URL: 'http://localhost:5173',
    });

    expect(getFrontendUrl(config)).toBe('http://localhost:5173');
  });

  it('removes a trailing slash and has a local default', () => {
    expect(
      getFrontendUrl(
        new ConfigService({
          FRONTEND_URL: 'https://app.example.com/',
        }),
      ),
    ).toBe('https://app.example.com');
    expect(getFrontendUrl(new ConfigService())).toBe(
      'http://localhost:5173',
    );
  });
});
