import { describe, expect, it } from 'vitest';
import {
  hasSharedLoginIp,
  normalizePublicLoginIp,
  normalizeSameIpTradeConfig,
} from './sameIpTradeGuard.js';

describe('sameIpTradeGuard', () => {
  it('normalizes public IPs and filters private/loopback/proxy gateway IPs', () => {
    expect(normalizePublicLoginIp('180.152.58.242')).toBe('180.152.58.242');
    expect(normalizePublicLoginIp('::ffff:182.43.118.75')).toBe('182.43.118.75');
    expect(normalizePublicLoginIp('114.66.54.183, 172.18.0.1')).toBe('114.66.54.183');

    // Internal proxy / private / loopback IPs must be ignored
    expect(normalizePublicLoginIp('172.18.0.1')).toBeNull();
    expect(normalizePublicLoginIp('10.10.10.12')).toBeNull();
    expect(normalizePublicLoginIp('192.168.1.5')).toBeNull();
    expect(normalizePublicLoginIp('127.0.0.1')).toBeNull();
    expect(normalizePublicLoginIp('::1')).toBeNull();
    expect(normalizePublicLoginIp(null)).toBeNull();
  });

  it('detects shared login IPs while respecting whitelist', () => {
    const a = new Set(['180.152.58.242', '114.66.54.183']);
    const b = new Set(['114.66.54.183']);
    const c = new Set(['222.215.178.231']);

    expect(hasSharedLoginIp(a, b)).toBe('114.66.54.183');
    expect(hasSharedLoginIp(a, c)).toBeNull();
    expect(hasSharedLoginIp(a, b, new Set(['114.66.54.183']))).toBeNull();
    expect(hasSharedLoginIp(new Set(), b)).toBeNull();
  });

  it('normalizes config with safe defaults and whitelist deduplication', () => {
    const def = normalizeSameIpTradeConfig(undefined);
    expect(def).toEqual({ enabled: true, lookbackHours: 168, whitelistIps: [] });

    const custom = normalizeSameIpTradeConfig({
      enabled: false,
      lookbackHours: 72,
      whitelistIps: '180.152.58.242, 172.18.0.1\n180.152.58.242',
    });
    expect(custom).toEqual({
      enabled: false,
      lookbackHours: 72,
      whitelistIps: ['180.152.58.242'],
    });
  });
});
