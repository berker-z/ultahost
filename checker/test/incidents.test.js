import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluate } from '../src/rules.js';
import { initialState, step } from '../src/incidents.js';

const TICK = 10_000;

/** A healthy tick, shaped like what server.js gets from probe.js + collect.js. */
function healthy(t, over = {}) {
  return {
    t,
    reachable: true,
    http: { status: 200, ms: 120 },
    disk: { pct: 50, usedGb: 25, totalGb: 50 },
    mem: { pct: 40, usedMb: 800, totalMb: 2000 },
    cpu: { pct: 10, cores: 2 },
    syncthing: { active: 'active', health: '{"status":"OK"}' },
    ...over,
  };
}

/** The box does not answer at all: probe fails and ssh gets nothing. */
function unreachable(t) {
  return { t, reachable: false, http: { status: null, ms: null }, disk: null, mem: null, cpu: null, syncthing: null };
}

const diskFull = (t) => healthy(t, { disk: { pct: 95, usedGb: 47.5, totalGb: 50 } });
const syncthingDown = (t) => healthy(t, { syncthing: { active: 'failed', health: '' } });

/** Run samples through evaluate() then step(), the way server.js's tick loop does. */
function run(makers) {
  let evaluation = null;
  let state = initialState();
  const events = [];
  const opened = [];
  makers.forEach((make, i) => {
    const t = 1_700_000_000_000 + i * TICK;
    evaluation = evaluate(make(t), evaluation);
    const result = step(state, evaluation.checks, t);
    state = result.state;
    events.push(...result.events);
    if (result.changed && !result.changed.endedAt) opened.push(result.changed);
  });
  return { state, events, opened, alerts: events.filter((e) => e.kind === 'alert') };
}

const repeat = (n, make) => Array.from({ length: n }, () => make);

// Guards against: a long outage re-opening incidents or re-sending the "down" email every tick.
test('one outage gives one incident and one alert each way', () => {
  const r = run([...repeat(6, unreachable), ...repeat(2, healthy)]);
  assert.equal(r.opened.length, 1);
  assert.equal(r.events.filter((e) => e.kind === 'incident-open').length, 1);
  assert.equal(r.events.filter((e) => e.kind === 'incident-close').length, 1);
  assert.equal(r.alerts.length, 2);
  assert.equal(r.alerts[0].level, 'crit');
  assert.equal(r.alerts[1].level, 'ok');
  assert.equal(r.state.open, null);
});

// Guards against: paging the customer for a single bad reading (a restart, one slow probe).
test('a single crit tick never pages', () => {
  const r = run([healthy, healthy, syncthingDown, healthy, healthy]);
  assert.equal(r.opened.length, 0);
  assert.equal(r.alerts.length, 0);
  assert.equal(r.state.open, null);
});

// Guards against: an unreachable box showing "disk 0%" (looks healthy) instead of "unknown, last seen 50%".
test('unreachable means unknown with last seen values, never zero', () => {
  const before = evaluate(healthy(1000), null);
  const after = evaluate(unreachable(1000 + TICK), before);
  for (const id of ['disk', 'mem', 'cpu']) {
    const c = after.checks.find((x) => x.id === id);
    assert.equal(c.state, 'unknown', `${id} state`);
    assert.equal(c.value, null, `${id} value`);
    assert.equal(c.lastSeen?.t, 1000, `${id} lastSeen.t`);
  }
  assert.equal(after.checks.find((x) => x.id === 'disk').lastSeen.value, 50);
  assert.equal(after.checks.find((x) => x.id === 'mem').lastSeen.value, 40);
  assert.equal(after.checks.find((x) => x.id === 'cpu').lastSeen.value, 10);
});

// Guards against: a flapping server flooding the inbox with a down/recovered pair per flap.
test('a flapping server sends one unstable alert, not one per flap', () => {
  const cycle = [diskFull, diskFull, healthy, healthy];
  const count = (r, kind) => r.events.filter((e) => e.kind === kind).length;

  const two = run([...cycle, ...cycle]);
  assert.equal(two.opened.length, 2);
  assert.equal(two.alerts.length, 4);

  const three = run([...cycle, ...cycle, ...cycle]);
  assert.equal(three.opened.length, 3);
  assert.equal(three.alerts.length, 5);
  assert.equal(three.opened[2].flapping, true);
  assert.match(three.alerts[4].message, /^email due: flapping: down 3 times in 15 min \(disk\)$/);

  const six = run(repeat(6, cycle).flat());
  assert.equal(six.opened.length, 3);
  assert.equal(six.alerts.length, 5);
  assert.equal(count(six, 'incident-close'), 2);
  assert.equal(six.state.open?.flapping, true);
  assert.ok(count(six, 'state') >= 11, 'every flap still shows as a state event');

  // Each cycle ends with 2 clean ticks, so 57 more make 59 clean in a row: one short of closing.
  const settled = run([...repeat(6, cycle).flat(), ...repeat(57, healthy)]);
  assert.equal(settled.alerts.length, 5);
  assert.notEqual(settled.state.open, null);

  const closed = run([...repeat(6, cycle).flat(), ...repeat(60, healthy)]);
  assert.equal(closed.opened.length, 3);
  assert.equal(closed.alerts.length, 6);
  assert.equal(count(closed, 'incident-close'), 3);
  assert.match(closed.alerts[5].message, /^email due: resolved after .+: flapping: /);
  assert.equal(closed.alerts[5].level, 'ok');
  assert.equal(closed.state.open, null);
});
