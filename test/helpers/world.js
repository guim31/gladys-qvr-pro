// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, an in-memory QVR Pro with the
// three cameras of the fixtures, a temporary /data and a manual clock, with
// the integration wired on top through registerHandlers. No periodic timer
// runs: the tests read QVR Pro with `world.read()`. (From guim31/gladys-wisenet.)
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';
import { FakeQvr, GUIDS, PASSWORD, USERNAME } from './fakeQvr.js';

// The integration logs its lifecycle; keep the test output readable.
process.env.LOG_LEVEL ??= 'silent';

export const BASE_CONFIG = {
  host: '192.0.2.10',
  port: 8080,
  https: false,
  username: USERNAME,
  password: PASSWORD,
  cameras: '',
  snapshot_interval: '60',
  language: 'en',
};

/** A manual clock. */
export function createClock(start = Date.UTC(2026, 11, 14, 9, 0, 0)) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

export async function settle(rounds = 30) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

/**
 * @param {object} [options]
 * @param {FakeQvr} [options.qvr]
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.created] devices already created in Gladys
 * @param {string} [options.dataDir]
 */
export async function createWorld({
  clock = createClock(),
  qvr = new FakeQvr(),
  config = BASE_CONFIG,
  created = [],
  connect = true,
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-qvr-pro-')),
  timings = {},
} = {}) {
  const gladys = createFakeGladys({ config, devices: created });
  const app = registerHandlers(gladys, {
    store: new Store(dataDir),
    request: qvr.request,
    timers: false,
    timings,
    now: clock.now,
  });
  const world = {
    gladys,
    fake: gladys.fake,
    qvr,
    app,
    hub: app.hub,
    clock,
    dataDir,
    /** One read of the camera list, as the timer does. */
    async read() {
      clock.advance(30_000);
      await app.hub.refresh();
      await settle();
    },
    /** One tick of the image timer. */
    async imageTick() {
      await app.hub.imageTick();
      await settle();
    },
  };
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return world;
}

/** External ids of a camera of the fixtures (0, 1, 2). */
export const cameraIds = (gladys, index = 0) => gladys.externalIds('camera', GUIDS[index]);

/** Add every discovered device in Gladys, as the user would. */
export async function createAll(world) {
  for (const device of world.fake.discoveredDevices) {
    await world.fake.deviceCreated(device);
  }
  await settle();
}

export { FakeQvr, GUIDS, PASSWORD, USERNAME };
