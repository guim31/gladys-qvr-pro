// -----------------------------------------------------------------------------
// What the integration writes at the default level (info): the lifecycle
// only. A normal cycle (reads, images, widget) writes nothing; a failure that
// repeats is logged once, and its end once. Never the password nor the
// session id. (From guim31/gladys-wisenet.)
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_CONFIG,
  GUIDS,
  PASSWORD,
  cameraIds,
  createAll,
  createWorld,
} from './helpers/world.js';

/** Capture the lines of the SDK logger at a level. */
function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  const lines = [];
  const record =
    (stream) =>
    (...args) =>
      lines.push({
        stream,
        text: args.map((arg) => (arg instanceof Error ? arg.stack : String(arg))).join(' '),
      });
  t.mock.method(console, 'log', record('out'));
  t.mock.method(console, 'error', record('err'));
  t.mock.method(console, 'warn', record('err'));
  return {
    lines,
    clear: () => lines.splice(0),
    texts: () => lines.map((line) => line.text),
  };
}

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

// The message, without the date, level and logger name.
const bare = (logs) => logs.texts().map((text) => text.replace(/^(\[[^\]]*\] ){3}/, ''));
const secret = (text) => text.includes(PASSWORD) || /sid\d{5}/.test(text);

test('a normal cycle writes nothing at info', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  assert.ok(
    logs.texts().some((text) => text.includes('Starting with QVR Pro at http://192.0.2.10:8080')),
    'the start is logged',
  );
  await createAll(w);
  logs.clear();
  for (let i = 0; i < 3; i += 1) {
    w.clock.advance(60_000);
    w.qvr.camera(GUIDS[1]).rec_state = i % 2 ? 'RECORDING' : 'NOT_RECORDING';
    await w.read();
    await w.imageTick();
    await w.fake.widgetGet('camera', {
      settings: { camera: cameraIds(w.gladys).device },
      language: 'en',
    });
  }
  assert.deepEqual(logs.texts(), []);
});

test('QVR Pro down is logged once, and once when it is back', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  await createAll(w);
  logs.clear();
  w.qvr.down = true;
  for (let i = 0; i < 6; i += 1) {
    await w.read();
  }
  assert.deepEqual(
    bare(logs).filter((text) => !text.startsWith('Camera ')),
    ['QVR Pro at http://192.0.2.10:8080 does not answer (ECONNREFUSED)'],
  );
  logs.clear();
  w.qvr.down = false;
  await w.read();
  await w.read();
  assert.ok(bare(logs).includes('QVR Pro at http://192.0.2.10:8080 answers again'));
});

test('a refused password is logged once; never a password', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t, { config: { ...BASE_CONFIG, password: 'Wrong-Secret-9' } });
  for (let i = 0; i < 4; i += 1) {
    await w.read();
  }
  const refused = logs.texts().filter((text) => /refused the user name or the password/.test(text));
  assert.equal(refused.length, 1);
  for (const text of logs.texts()) {
    assert.ok(!text.includes('Wrong-Secret-9'), text);
  }
});

test('a user command is one line', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  await createAll(w);
  logs.clear();
  const camera = cameraIds(w.gladys).device;
  await w.fake.sceneAction('record_clip', { camera, duration: '5' });
  assert.deepEqual(bare(logs), ['Manual recording of Front Door started for 5 min']);
});

test('LOG_LEVEL=debug shows the failures; never the password nor the session', async (t) => {
  const logs = captureLogs(t, 'debug');
  const w = await world(t);
  await createAll(w);
  w.qvr.expireSessions();
  await w.read();
  w.qvr.down = true;
  await w.read();
  assert.ok(logs.texts().some((text) => text.includes('Cannot read the camera list')));
  for (const text of logs.texts()) {
    assert.ok(!secret(text), text);
  }
});

test('a timed stop that keeps failing is logged once', async (t) => {
  const logs = captureLogs(t);
  const w = await world(t);
  await createAll(w);
  const camera = cameraIds(w.gladys).device;
  await w.fake.sceneAction('record_clip', { camera, duration: '1' });
  logs.clear();
  w.qvr.permission = false;
  for (let i = 0; i < 5; i += 1) {
    await w.read();
  }
  assert.equal(bare(logs).filter((text) => text.includes('refused')).length, 1);
  logs.clear();
  w.qvr.permission = true;
  w.app.hub.client.reset();
  await w.read();
  assert.deepEqual(bare(logs), ['Manual recording of Front Door stopped']);
});
