// Tests for the append-only audit log: hash chaining, tamper detection,
// filtering, and export formatting. Run with `npm test`.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  appendEvent,
  verifyChain,
  filterEvents,
  toCSV,
  toJSON,
  GENESIS_HASH,
} from '../js/audit.js';

const sampleData = [
  { actorName: 'Alex Operator', actorRole: 'operator', action: 'suggest', routeId: 'RT-1', asset: 'AGV-1', reason: 'obstacle', status: 'pending', requestId: 'OVR-0001', timestamp: '2026-01-01T10:00:00.000Z' },
  { actorName: 'Sam Supervisor', actorRole: 'supervisor', action: 'authorize', routeId: 'RT-1', asset: 'AGV-1', reason: 'ok', status: 'authorized', requestId: 'OVR-0001', timestamp: '2026-01-02T11:30:00.000Z' },
  { actorName: 'Riley Safety', actorRole: 'safety_officer', action: 'override', routeId: 'RT-2', asset: 'AMR-3', reason: 'hazard', status: 'overridden', requestId: 'OVR-0002', timestamp: '2026-01-03T09:15:00.000Z' },
];

async function buildLog() {
  let log = [];
  for (const d of sampleData) log = await appendEvent(log, d);
  return log;
}

test('appendEvent assigns sequential seq and chains hashes', async () => {
  const log = await buildLog();
  assert.equal(log.length, 3);
  assert.deepEqual(log.map((e) => e.seq), [1, 2, 3]);
  assert.equal(log[0].prevHash, GENESIS_HASH);
  assert.equal(log[1].prevHash, log[0].hash);
  assert.equal(log[2].prevHash, log[1].hash);
  for (const e of log) assert.match(e.hash, /^[0-9a-f]{64}$/);
});

test('appendEvent does not mutate the input log (append-only)', async () => {
  let log = [];
  const log1 = await appendEvent(log, sampleData[0]);
  assert.equal(log.length, 0, 'original array untouched');
  const log2 = await appendEvent(log1, sampleData[1]);
  assert.equal(log1.length, 1, 'previous array untouched');
  assert.equal(log2.length, 2);
});

test('verifyChain accepts an untampered log', async () => {
  const log = await buildLog();
  const res = await verifyChain(log);
  assert.equal(res.valid, true);
  assert.equal(res.brokenAt, null);
});

test('verifyChain detects an edited field', async () => {
  const log = await buildLog();
  const tampered = log.map((e) => ({ ...e }));
  tampered[1] = { ...tampered[1], reason: 'edited after the fact' };
  const res = await verifyChain(tampered);
  assert.equal(res.valid, false);
  assert.equal(res.brokenAt, 2);
});

test('verifyChain detects a deleted row (broken prevHash link)', async () => {
  const log = await buildLog();
  const tampered = [log[0], log[2]]; // drop the middle event
  const res = await verifyChain(tampered);
  assert.equal(res.valid, false);
  assert.equal(res.brokenAt, 3);
});

test('filterEvents filters by action, actor, route, date, and free text', async () => {
  const log = await buildLog();
  assert.equal(filterEvents(log, { action: 'override' }).length, 1);
  assert.equal(filterEvents(log, { actor: 'sam' }).length, 1);
  assert.equal(filterEvents(log, { route: 'AGV-1' }).length, 2);
  assert.equal(filterEvents(log, { from: '2026-01-02', to: '2026-01-02' }).length, 1);
  assert.equal(filterEvents(log, { query: 'hazard' }).length, 1);
  assert.equal(filterEvents(log, {}).length, 3);
});

test('toCSV escapes commas and quotes and includes a header', async () => {
  let log = await buildLog();
  log = await appendEvent(log, { actorName: 'Q, "Quotey"', actorRole: 'operator', action: 'suggest', routeId: 'RT-9', asset: 'AGV-9', reason: 'has, comma and "quote"', status: 'pending', requestId: 'OVR-0003' });
  const csv = toCSV(log);
  const lines = csv.split('\n');
  assert.match(lines[0], /^seq,timestamp,actorName/);
  assert.equal(lines.length, log.length + 1);
  // The tricky row should quote fields containing commas/quotes.
  assert.ok(csv.includes('"Q, ""Quotey"""'));
  assert.ok(csv.includes('"has, comma and ""quote"""'));
});

test('toJSON round-trips the log', async () => {
  const log = await buildLog();
  const parsed = JSON.parse(toJSON(log));
  assert.deepEqual(parsed, log);
});
