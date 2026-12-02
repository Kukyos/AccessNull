import { describe, expect, it } from 'vitest';
import { percentile, type Row, summarize } from './metrics';
import { actionFor } from './telemetry';

const now = Date.parse('2026-12-02T10:30:30Z');
let id = 0;
const row = (secondsAgo: number, o: Partial<Row> = {}): Row => ({ id: ++id, at: new Date(now - secondsAgo * 1000).toISOString(), app: 'site', device: 'aaaaaaaa', action: 'page view', target: '/', ok: true, status: 200, ms: null, ...o });

describe('metrics', () => {
  it('percentile is nearest-rank', () => {
    expect(percentile([], 95)).toBeNull();
    expect(percentile([5], 95)).toBe(5);
    expect(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95)).toBe(95);
    expect(percentile([10, 20, 30, 40], 50)).toBe(20);
  });
  it('counts requests, errors, latency and active devices from rows', () => {
    const s = summarize([
      row(10, { ms: 100 }), row(20, { ms: 300, ok: false, status: 400 }), row(30, { action: 'heartbeat', device: 'bbbbbbbb' }),
      row(90, { ms: 200, app: 'novella', device: 'cccccccc' }), row(60 * 40, { ms: 9000 }), // 40 min ago: outside the window
    ], now);
    expect(s.requests).toBe(3); // heartbeats aren't requests
    expect(s.rpm).toBe(2);
    expect(s.failed).toBe(1);
    expect(s.errorRate).toBeCloseTo(1 / 3);
    expect(s.avg).toBe(200);
    expect(s.p95).toBe(300);
    expect(s.active).toBe(3); // aaaa, bbbb (heartbeat) and cccc, all within 2 minutes
    expect(s.activeByApp).toEqual({ site: 2, novella: 1 });
    expect(s.perMinute).toHaveLength(30);
    expect(s.perMinute.at(-1)).toMatchObject({ ok: 1, failed: 1, avg: 200, p95: 300 });
  });
  it('names Supabase requests', () => {
    expect(actionFor('POST', '/auth/v1/token')).toBe('sign in');
    expect(actionFor('GET', '/auth/v1/user')).toBe('account check');
    expect(actionFor('PATCH', '/rest/v1/profiles')).toBe('PATCH /rest/profiles');
  });
});
