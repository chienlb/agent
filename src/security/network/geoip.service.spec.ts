import { GeoIpService } from './geoip.service.js';

describe('GeoIpService', () => {
  const geoip = new GeoIpService();

  it('locates a public address', () => {
    expect(geoip.locate('8.8.8.8')).toEqual({
      ip: '8.8.8.8',
      country: 'US',
      region: null,
      city: null,
      timezone: 'America/Chicago',
      latitude: 37.751,
      longitude: -97.822,
    });
  });

  it('returns no location for a loopback address', () => {
    expect(geoip.locate('::ffff:127.0.0.1')).toEqual({
      ip: '127.0.0.1',
      country: null,
      region: null,
      city: null,
      timezone: null,
      latitude: null,
      longitude: null,
    });
  });
});
