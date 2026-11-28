import { Injectable } from '@nestjs/common';
import { createRequire } from 'node:module';
import type { Lookup } from 'geoip-lite';
import type { GeoIp } from '../../common/http/api-response.js';

const { lookup } = createRequire(import.meta.url)('geoip-lite') as {
  lookup(ip: string): Lookup | null;
};

@Injectable()
export class GeoIpService {
  locate(ip: string): GeoIp {
    const normalized = ip.startsWith('::ffff:') ? ip.slice('::ffff:'.length) : ip;
    const hit = normalized ? lookup(normalized) : null;

    return {
      ip: normalized,
      country: text(hit?.country),
      region: text(hit?.region),
      city: text(hit?.city),
      timezone: text(hit?.timezone),
      latitude: hit?.ll?.[0] ?? null,
      longitude: hit?.ll?.[1] ?? null,
    };
  }
}

function text(value: string | undefined): string | null {
  return value && value.length > 0 ? value : null;
}
