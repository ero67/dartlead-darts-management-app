import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDeviceCounter, deviceEvents, niceMax, shares } from './usage.js';

const today = '2027-04-14';
test('a device is counted once a day and once a month', () => {
  assert.deepEqual(deviceEvents({ countedOn: '2027-04-14', hasOldData: true, today }), []);
  assert.deepEqual(deviceEvents({ countedOn: '2027-04-13', hasOldData: true, today }), ['device_day']);
  assert.deepEqual(deviceEvents({ countedOn: '2027-03-31', hasOldData: true, today }), ['device_day', 'device_month']);
  assert.deepEqual(deviceEvents({ countedOn: '2026-04-13', hasOldData: true, today }), ['device_day', 'device_month']);
});
test('only a device without DartLead data is new', () => {
  assert.deepEqual(deviceEvents({ countedOn: null, hasOldData: false, today }), ['device_day', 'device_month', 'device_new']);
  assert.deepEqual(deviceEvents({ countedOn: null, hasOldData: true, today }), ['device_day', 'device_month']);
});
test('a new device whose first count never got through is still new', () => {
  assert.deepEqual(deviceEvents({ countedOn: 'new', hasOldData: true, today }), ['device_day', 'device_month', 'device_new']);
});

function setup({ stored = {}, results = [] } = {}) {
  const data = new Map(Object.entries(stored));
  const storage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value))
  };
  const sent = [];
  const clock = { today };
  const check = createDeviceCounter({
    getStorage: () => storage,
    send: async (events) => {
      sent.push(events);
      return results.length ? results.shift() : true;
    },
    getToday: () => clock.today
  });
  return { check, data, sent, clock };
}

test('a new device offline on its first open is still counted as new later', async () => {
  const { check, data, sent } = setup({ results: [false] });
  await check();
  assert.notEqual(data.get('dartlead-counted-on'), today);
  data.set('darts-device-id', 'x'); // rendering creates it
  await check();
  assert.deepEqual(sent[1], ['device_day', 'device_month', 'device_new']);
  assert.equal(data.get('dartlead-counted-on'), today);
});

test('an old device that was offline is not turned into a new one', async () => {
  const { check, sent } = setup({ stored: { 'darts-device-id': 'x' }, results: [false] });
  await check();
  await check();
  assert.deepEqual(sent[1], ['device_day', 'device_month']);
});

test('a failed send is retried and the day is stored only once it gets through', async () => {
  const { check, data, sent } = setup({ stored: { 'dartlead-counted-on': '2027-04-13' }, results: [false] });
  await check();
  assert.equal(data.get('dartlead-counted-on'), '2027-04-13');
  await check();
  assert.deepEqual(sent[1], ['device_day']);
  assert.equal(data.get('dartlead-counted-on'), today);
});

test('blocked storage sends nothing and never rejects', async () => {
  const blocked = () => { throw new Error('blocked'); };
  const storages = [
    blocked,
    () => ({ getItem: blocked, setItem: blocked }),
    () => ({ getItem: () => null, setItem: blocked }),
    () => ({ getItem: (key) => (key === 'darts-device-id' ? 'x' : null), setItem: blocked }),
    () => ({ getItem: () => '2027-04-13', setItem: blocked })
  ];
  for (const getStorage of storages) {
    const sent = [];
    const check = createDeviceCounter({ getStorage, send: async (events) => sent.push(events), getToday: () => today });
    await check();
    assert.deepEqual(sent, []);
  }
});

test('a second check while the first is being sent does nothing', async () => {
  let calls = 0;
  let finish;
  const data = new Map();
  const check = createDeviceCounter({
    getStorage: () => ({ getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }),
    send: () => { calls += 1; return new Promise((resolve) => { finish = resolve; }); },
    getToday: () => today
  });
  const first = check();
  await check();
  assert.equal(calls, 1);
  finish(true);
  await first;
});

test('nothing more the same day, one device_day the next', async () => {
  const { check, sent, clock } = setup();
  await check();
  await check();
  assert.equal(sent.length, 1);
  clock.today = '2027-04-15';
  await check();
  assert.deepEqual(sent[1], ['device_day']);
});

test('a send that rejects does not block later checks', async () => {
  let calls = 0;
  const data = new Map();
  const check = createDeviceCounter({
    getStorage: () => ({ getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }),
    send: async () => { calls += 1; throw new Error('offline'); },
    getToday: () => today
  });
  await check();
  await check();
  assert.equal(calls, 2);
});

test('the chart top is a round number with a whole middle line', () => {
  assert.deepEqual([0, 3, 33, 60, 62, 101].map(niceMax), [2, 4, 40, 60, 100, 200]);
});
test('version shares are whole percents, and nothing counted is an empty list', () => {
  assert.deepEqual(shares([{ version: '1.21.0', count: 2 }, { version: '1.20.0', count: 1 }]),
    [{ version: '1.21.0', percent: 67 }, { version: '1.20.0', percent: 33 }]);
  assert.deepEqual(shares([]), []);
});
