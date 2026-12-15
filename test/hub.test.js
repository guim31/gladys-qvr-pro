// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and the in-memory
// QVR Pro: discovery, states, transport badges, the offline trigger, images,
// the recording switch, the scene actions, the widget, the outages and the
// refused password. The clock is manual; no timer runs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { smallJpeg } from './helpers/jpeg.js';
import {
  BASE_CONFIG,
  FakeQvr,
  GUIDS,
  cameraIds,
  createAll,
  createWorld,
  settle,
} from './helpers/world.js';

async function world(t, options) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const recordingOf = (w, index = 0) =>
  w.fake.lastState(cameraIds(w.gladys, index).feature('recording'));
const lastTransport = (w, index = 0) =>
  w.fake.transports
    .filter((entry) => entry.device_external_id === cameraIds(w.gladys, index).device)
    .at(-1)?.transport;
const deviceOf = (w, index = 0) =>
  w.fake.devices.find((device) => device.external_id === cameraIds(w.gladys, index).device);

test('one camera device per QVR Pro camera, connected, nothing published before "Add"', async (t) => {
  const w = await world(t);
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
  assert.deepEqual(
    w.fake.discoveredDevices.map((device) => device.name),
    ['Front Door', 'Side Entry', 'Back Door'],
  );
  assert.equal(w.fake.discoveredDevices[0].model, 'DoorBird D201 (QVR Pro)');
  assert.equal(w.fake.states.length, 0);
  assert.equal(w.fake.transports.length, 0);
  assert.equal(w.fake.cameraImages.length, 0);
});

test('"Cameras to import" keeps only the channels listed', async (t) => {
  const w = await world(t, { config: { ...BASE_CONFIG, cameras: '1, 3' } });
  assert.deepEqual(
    w.fake.discoveredDevices.map((device) => device.name),
    ['Front Door', 'Back Door'],
  );
});

test('adding a device sends its state, its badge and an image', async (t) => {
  const w = await world(t);
  await createAll(w);
  assert.equal(recordingOf(w), 0);
  assert.equal(lastTransport(w), 'local');
  assert.equal(w.fake.cameraImages.length, 3);
  assert.equal(w.fake.cameraImages[0].device_external_id, cameraIds(w.gladys).device);
  assert.match(w.fake.cameraImages[0].image, /^image\/jpg;base64,\/9j\//);
  assert.ok(w.fake.widgetRefreshes.includes('camera'));
});

test('the recording switch starts and stops the manual recording of QVR Pro', async (t) => {
  const w = await world(t);
  await createAll(w);
  const device = deviceOf(w);
  const feature = device.features.find((item) => item.external_id.endsWith(':recording'));
  let ack = await w.fake.setValue(device, feature, 1);
  assert.equal(ack.success, true);
  assert.equal(w.qvr.camera(GUIDS[0]).rec_state, 'RECORDING');
  assert.equal(recordingOf(w), 1);
  ack = await w.fake.setValue(device, feature, 0);
  assert.equal(ack.success, true);
  assert.equal(w.qvr.camera(GUIDS[0]).rec_state, 'NOT_RECORDING');
  assert.equal(recordingOf(w), 0);
});

test('a recording started in QVR Pro (schedule, alarm) shows at the next read', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.qvr.camera(GUIDS[1]).rec_state = 'RECORDING';
  await w.read();
  assert.equal(recordingOf(w, 1), 1);
  const before = w.fake.states.length;
  await w.read();
  assert.equal(w.fake.states.length, before, 'only the changes are published');
});

test('a camera QVR Pro loses: badge unreachable, trigger once, back to local', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.qvr.camera(GUIDS[2]).status = 'NVR_CAM_DISCONNECTED';
  await w.read();
  await w.read();
  assert.equal(lastTransport(w, 2), 'unreachable');
  assert.deepEqual(w.fake.sceneEvents, [
    {
      key: 'camera_offline',
      data: { camera: cameraIds(w.gladys, 2).device, camera_name: 'Back Door' },
    },
  ]);
  w.qvr.camera(GUIDS[2]).status = 'NVR_CAM_CONNECTED';
  await w.read();
  assert.equal(lastTransport(w, 2), 'local');
});

test('the trigger carries the name given in Gladys', async (t) => {
  const w = await world(t);
  await createAll(w);
  await w.fake.deviceUpdated({ ...deviceOf(w), name: 'Porte' });
  w.qvr.camera(GUIDS[0]).status = 'NVR_CAM_CONNECT_FAIL';
  await w.read();
  assert.equal(w.fake.sceneEvents[0].data.camera_name, 'Porte');
});

test('QVR Pro down: one lost answer is tolerated, the second takes every camera offline', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.qvr.down = true;
  await w.read();
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
  assert.equal(w.fake.sceneEvents.length, 0);
  await w.read();
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.equal(typeof w.fake.connectionStatus.message.fr, 'string');
  assert.equal(w.fake.sceneEvents.length, 3);
  assert.equal(lastTransport(w, 1), 'unreachable');
  w.qvr.down = false;
  await w.read();
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
  assert.equal(lastTransport(w, 1), 'local');
});

test('a refused password: one login, a status to fix, no retry until "Check the connection"', async (t) => {
  const qvr = new FakeQvr();
  const w = await world(t, { qvr, config: { ...BASE_CONFIG, password: 'wrong' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /refused the user name or the password/);
  for (let i = 0; i < 5; i += 1) {
    await w.read();
  }
  assert.equal(qvr.logins.length, 1);
  const ack = await w.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /refusé/);
  assert.equal(qvr.logins.length, 2);
  // The right password saved: a new client, connected.
  await w.fake.configUpdated(BASE_CONFIG);
  await settle();
  assert.deepEqual(w.fake.connectionStatus, { connected: true });
});

test('no configuration: a status saying what to enter, and actions that say it in red', async (t) => {
  const w = await world(t, { config: { language: 'fr' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /Saisissez/);
  const ack = await w.fake.action('test_connection');
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /Saisissez/);
});

test('"Check the connection" lists the cameras, in green', async (t) => {
  const w = await world(t, { config: { ...BASE_CONFIG, cameras: '1, 2, porch' } });
  const ack = await w.fake.action('test_connection');
  assert.equal(ack.success, true);
  assert.match(ack.data.message.en, /QVR Pro answers at http:\/\/192\.0\.2\.10:8080: 2 camera/);
  assert.match(ack.data.message.fr, /Non compris dans « Caméras à importer » : porch/);
});

test('images: every interval to the cameras added, none when set to "Only when asked"', async (t) => {
  const w = await world(t);
  await createAll(w);
  const sent = w.fake.cameraImages.length;
  w.clock.advance(30_000);
  await w.imageTick();
  assert.equal(w.fake.cameraImages.length, sent, 'not yet due');
  w.clock.advance(31_000);
  await w.imageTick();
  assert.equal(w.fake.cameraImages.length, sent + 3);

  const quiet = await world(t, { config: { ...BASE_CONFIG, snapshot_interval: '0' } });
  await createAll(quiet);
  const first = quiet.fake.cameraImages.length;
  quiet.clock.advance(3_600_000);
  await quiet.imageTick();
  assert.equal(quiet.fake.cameraImages.length, first);
});

test('a large snapshot is made smaller than the 150 KB Gladys takes', async (t) => {
  const qvr = new FakeQvr();
  // Noise compresses badly: a 1280 × 720 frame of several hundred kB.
  const data = Buffer.alloc(1280 * 720 * 4);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (i * 7919) % 251;
  }
  const { default: jpeg } = await import('jpeg-js');
  qvr.image = Buffer.from(jpeg.encode({ width: 1280, height: 720, data }, 95).data);
  assert.ok(qvr.image.length > 150 * 1024);
  const w = await world(t, { qvr });
  const ack = await w.fake.getImage({ external_id: cameraIds(w.gladys).device });
  assert.equal(ack.success, true);
  assert.ok(ack.data.image.length <= 150 * 1024);
});

test('getImage: a fresh image, or a recent one when QVR Pro fails, else an error', async (t) => {
  const w = await world(t);
  const device = { external_id: cameraIds(w.gladys).device };
  let ack = await w.fake.getImage(device);
  assert.equal(ack.success, true);
  w.qvr.image = Buffer.from('not a jpeg');
  ack = await w.fake.getImage(device);
  assert.equal(ack.success, true, 'the image of a moment ago');
  w.clock.advance(10 * 60 * 1000);
  ack = await w.fake.getImage(device);
  assert.equal(ack.success, false);
  w.qvr.image = smallJpeg();
});

test('"Record for a while" stops the recording by itself, even after a restart', async (t) => {
  const w = await world(t);
  await createAll(w);
  const camera = cameraIds(w.gladys).device;
  let ack = await w.fake.sceneAction('record_clip', { camera, duration: '5' });
  assert.equal(ack.success, true);
  assert.equal(w.qvr.camera(GUIDS[0]).rec_state, 'RECORDING');
  await w.app.stop();
  const saved = JSON.parse(readFileSync(join(w.dataDir, 'qvr-pro-state.json'), 'utf8'));
  assert.equal(saved.stops[GUIDS[0]], w.clock.now() + 5 * 60 * 1000);

  // The integration restarts with the same /data and the same QVR Pro.
  const again = await world(t, { qvr: w.qvr, dataDir: w.dataDir, clock: w.clock });
  assert.equal(w.qvr.camera(GUIDS[0]).rec_state, 'RECORDING');
  w.clock.advance(5 * 60 * 1000);
  await again.read();
  assert.equal(w.qvr.camera(GUIDS[0]).rec_state, 'NOT_RECORDING');
  await again.app.stop();
  const after = JSON.parse(readFileSync(join(w.dataDir, 'qvr-pro-state.json'), 'utf8'));
  assert.deepEqual(after.stops, {});

  ack = await again.fake.sceneAction('record_clip', { camera, duration: '7' });
  assert.equal(ack.success, false);
  assert.equal(typeof ack.error.fr, 'string');
});

test('"Record for a while" refused by QVR Pro (rights) fails in red, in four languages', async (t) => {
  const w = await world(t);
  w.qvr.permission = false;
  const ack = await w.fake.sceneAction('record_clip', {
    camera: cameraIds(w.gladys).device,
    duration: '1',
  });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /droit/);
  assert.equal(typeof ack.error.es, 'string');
});

test('"Refresh the image" sends one now, or says why not', async (t) => {
  const w = await world(t);
  await createAll(w);
  const before = w.fake.cameraImages.length;
  let ack = await w.fake.sceneAction('refresh_image', { camera: cameraIds(w.gladys).device });
  assert.equal(ack.success, true);
  assert.equal(w.fake.cameraImages.length, before + 1);
  ack = await w.fake.sceneAction('refresh_image', { camera: 'ext:test-integration:camera:NOPE' });
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /pas une caméra de QVR Pro/);
  ack = await w.fake.sceneAction('refresh_image', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.en, /Choose a camera/);
});

test('the widget: image, recording, online, buttons; each group can be hidden', async (t) => {
  const w = await world(t);
  await createAll(w);
  const camera = cameraIds(w.gladys).device;
  let ack = await w.fake.widgetGet('camera', { settings: { camera }, language: 'fr' });
  assert.equal(ack.success, true);
  let content = ack.data.content;
  validateWidgetContent(content);
  assert.deepEqual(
    content.components.map((component) => component.type),
    ['text', 'image', 'status', 'button', 'button'],
  );
  assert.equal(content.components[3].label, 'Enregistrer');
  const image = await w.fake.widgetGetImage(content.components[1].key);
  assert.equal(image.success, true);

  ack = await w.fake.widgetAction('camera', 'record_1', {}, { settings: { camera } });
  assert.equal(ack.success, true);
  assert.equal(ack.data.message.fr, 'Enregistrement manuel démarré.');
  ack = await w.fake.widgetGet('camera', { settings: { camera }, language: 'fr' });
  assert.equal(ack.data.content.components[3].label, 'Arrêter');
  ack = await w.fake.widgetAction('camera', 'refresh_1', {}, { settings: { camera } });
  assert.equal(ack.success, true);

  ack = await w.fake.widgetGet('camera', {
    settings: { camera, show_recording_buttons: false, show_refresh_button: false },
  });
  content = ack.data.content;
  assert.deepEqual(
    content.components.map((component) => component.type),
    ['text', 'image', 'status'],
  );

  ack = await w.fake.widgetGet('camera', { settings: {}, language: 'de' });
  assert.match(ack.data.content.components[0].text, /Wähle/);
  ack = await w.fake.widgetAction('camera', 'record_1', {}, { settings: {} });
  assert.equal(ack.success, false);
  assert.equal(typeof ack.error.de, 'string');
});

test('an offline camera: no buttons in the widget', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.qvr.camera(GUIDS[0]).status = 'NVR_CAM_DISCONNECTED';
  await w.read();
  const ack = await w.fake.widgetGet('camera', {
    settings: { camera: cameraIds(w.gladys).device },
    language: 'en',
  });
  const types = ack.data.content.components.map((component) => component.type);
  assert.ok(!types.includes('button'));
  assert.match(ack.data.content.components[0].text, /offline/);
});

test('Gladys restarts: the states and badges are sent again', async (t) => {
  const w = await world(t);
  await createAll(w);
  const states = w.fake.states.length;
  await w.hub.resync(w.hub.config);
  await settle();
  assert.ok(w.fake.states.length >= states + 3);
});

test('a Gladys that polls anyway gets a fresh read', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.qvr.camera(GUIDS[0]).rec_state = 'RECORDING';
  const ack = await w.fake.poll(deviceOf(w));
  assert.equal(ack.success, true);
  assert.equal(recordingOf(w), 1);
});

test('a camera removed from QVR Pro: its badge says unreachable, no trigger', async (t) => {
  const w = await world(t);
  await createAll(w);
  w.qvr.cameras.splice(2, 1);
  await w.read();
  assert.equal(lastTransport(w, 2), 'unreachable');
  assert.equal(w.fake.sceneEvents.length, 0);
  assert.equal(w.fake.discoveredDevices.length, 2);
});
