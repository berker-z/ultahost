import { test } from 'node:test';
import assert from 'node:assert/strict';
import { uptime, downsample, merge } from '../src/history.js';

const MIN = 60_000;
const now = Date.parse('2026-12-21T12:00:00Z');

/** 120 one-minute rollups ending now; the 10 minutes from 30 to 20 min ago were down. */
const rollups = Array.from({ length: 120 }, (_, i) => {
  const t = now - (120 - i) * MIN;
  const down = t >= now - 30 * MIN && t < now - 20 * MIN;
  return { t: new Date(t).toISOString(), up: down ? 0 : 6, total: 6, disk: 40, mem: 30, cpu: 5, httpMs: 100, worst: down ? 'crit' : 'ok' };
});

test('uptime per window over 2h of rollups with 10 down minutes', () => {
  const u = uptime(rollups, now);
  assert.equal(u.h1, 83.33); // 50 of 60 minutes up
  assert.equal(u.h24, 91.67); // 110 of 120
  assert.equal(u.d7, 91.67);
  assert.equal(u.d30, 91.67);
  assert.equal(u.coverageSince, new Date(now - 120 * MIN).toISOString());
});

test('no rollups means no uptime', () => {
  assert.deepEqual(uptime([], now), { h1: null, h24: null, d7: null, d30: null, coverageSince: null });
});

test('downsample keeps at most ~300 buckets and leaves empty ones at total 0', () => {
  const pts = downsample(rollups, 30 * 24 * 60 * MIN, now);
  assert.ok(pts.length <= 301);
  assert.equal(pts.reduce((a, p) => a + p.total, 0), 720);
  assert.equal(pts[0].total, 0);
  assert.equal(pts[0].worst, 'unknown');
  assert.equal(merge('x', rollups.slice(85, 95)).worst, 'crit');
});
