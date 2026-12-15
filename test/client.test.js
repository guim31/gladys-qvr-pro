// -----------------------------------------------------------------------------
// The QVR Pro client against the in-memory QVR Pro (pyqvrpro's recorded
// answers): login, flavour, expired session, refused password, 2-step
// account, permissions, errors that never carry the session id.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ERROR_KINDS,
  QvrClient,
  describeCamera,
  onlineOf,
  parseServer,
  recordingOf,
} from '../src/qvr/client.js';
import { parseChannels } from '../src/config.js';
import { FakeQvr, GUIDS, LIST, PASSWORD, USERNAME } from './helpers/fakeQvr.js';

const client = (qvr, password = PASSWORD) =>
  new QvrClient({
    origin: 'http://192.0.2.10:8080',
    username: USERNAME,
    password,
    request: qvr.request,
  });

test('the server address: host, port, HTTPS, or a URL that says them', () => {
  assert.equal(parseServer({ host: '192.0.2.10' }).origin, 'http://192.0.2.10:8080');
  assert.equal(
    parseServer({ host: 'nas.local', port: 443, https: true }).origin,
    'https://nas.local:443',
  );
  assert.equal(parseServer({ host: 'https://192.0.2.10:8081/' }).origin, 'https://192.0.2.10:8081');
  assert.equal(parseServer({ host: 'https://192.0.2.10' }).origin, 'https://192.0.2.10:8080');
  assert.equal(parseServer({ host: '' }), null);
  assert.equal(parseServer({ host: 'http://admin:pw@192.0.2.10' }), null);
  assert.equal(parseServer({ host: '192.0.2.10', port: 0 }), null);
  assert.equal(parseServer({ host: 'ftp://192.0.2.10' }), null);
});

test('the cameras to import: channel numbers and ranges', () => {
  assert.deepEqual(parseChannels(''), { channels: null, invalid: [] });
  assert.deepEqual([...parseChannels('1, 3;5-7').channels], [1, 3, 5, 6, 7]);
  assert.deepEqual(parseChannels('2, door, 0').invalid, ['door', '0']);
  assert.deepEqual([...parseChannels('2, door').channels], [2]);
});

test('what the camera list says: identity, online, recording', () => {
  const camera = describeCamera(LIST.datas[1]);
  assert.deepEqual(camera, {
    guid: GUIDS[1],
    channel: 2,
    name: 'Side Entry',
    brand: 'DoorBird',
    model: 'D201',
    online: true,
    recording: false,
  });
  assert.equal(describeCamera({ name: 'no guid' }), null);
  assert.equal(onlineOf('NVR_CAM_CONNECT_IDLE'), true);
  assert.equal(onlineOf('NVR_CAM_CONNECTED'), true);
  assert.equal(onlineOf('NVR_CAM_DISCONNECTED'), false);
  assert.equal(onlineOf('NVR_CAM_CONNECT_FAIL'), false);
  assert.equal(onlineOf(''), null);
  assert.equal(onlineOf('SOMETHING'), null);
  assert.equal(recordingOf('NOT_RECORDING'), false);
  assert.equal(recordingOf('RECORDING'), true);
  assert.equal(recordingOf('MANUAL_RECORDING'), true);
  assert.equal(recordingOf(''), null);
});

test('login by POST, the password in base64, then the camera list', async () => {
  const qvr = new FakeQvr();
  const c = client(qvr);
  const list = await c.listCameras();
  assert.equal(list.length, 3);
  assert.equal(c.flavour, 'qvrpro');
  assert.deepEqual(
    qvr.calls.map((call) => `${call.method} ${call.path}`),
    ['GET /qvrentry', 'POST /cgi-bin/authLogin.cgi', 'GET /qvrpro/camera/list'],
  );
  // The session is kept.
  await c.listCameras();
  assert.equal(qvr.logins.length, 1);
});

test('QVR Elite: the paths start with /qvrelite', async () => {
  const qvr = new FakeQvr({ flavour: 'qvrelite' });
  const c = client(qvr);
  assert.equal((await c.listCameras()).length, 3);
  assert.equal(c.flavour, 'qvrelite');
});

test('a POST login not understood falls back to GET, as pyqvrpro logs in', async () => {
  const qvr = new FakeQvr();
  const original = qvr.request;
  qvr.request = (url, options = {}) =>
    options.method === 'POST'
      ? Promise.resolve({ status: 405, headers: {}, body: Buffer.from('') })
      : original(url, options);
  const c = client(qvr);
  assert.equal((await c.listCameras()).length, 3);
  assert.equal(qvr.logins.length, 1);
});

test('a refused password is tried once, then never again until reset()', async () => {
  const qvr = new FakeQvr();
  const c = client(qvr, 'wrong');
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.AUTH });
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.AUTH });
  await assert.rejects(c.snapshot(GUIDS[0]), { kind: ERROR_KINDS.AUTH });
  assert.equal(qvr.logins.length, 1, 'no second login: QTS blocks the address');
  c.reset();
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.AUTH });
  assert.equal(qvr.logins.length, 2);
});

test('an account with 2-step verification is refused once, with its own kind', async () => {
  const qvr = new FakeQvr();
  qvr.twoStep = true;
  const c = client(qvr);
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.TWO_STEP });
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.TWO_STEP });
  assert.equal(qvr.logins.length, 1);
});

for (const answer of ['http401', 'json']) {
  test(`an expired session (${answer}) logs in again once, then repeats the request`, async () => {
    const qvr = new FakeQvr();
    qvr.expiredAnswer = answer;
    const c = client(qvr);
    await c.listCameras();
    qvr.expireSessions();
    assert.equal((await c.listCameras()).length, 3);
    assert.equal(qvr.logins.length, 2);
  });
}

test('a session refused right after a new login is a missing right', async () => {
  const qvr = new FakeQvr();
  const c = client(qvr);
  await c.listCameras();
  // Every session is refused at once (the account may not read the cameras).
  const original = qvr.request;
  c.request = (url, options) => {
    if (url.includes('/camera/')) {
      qvr.expireSessions();
    }
    return original(url, options);
  };
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.PERMISSION });
  assert.equal(qvr.logins.length, 2, 'one new login, not a loop');
});

test('snapshots are JPEG; the manual recording starts and stops', async () => {
  const qvr = new FakeQvr();
  const c = client(qvr);
  const jpeg = await c.snapshot(GUIDS[0]);
  assert.equal(jpeg[0], 0xff);
  assert.equal(jpeg[1], 0xd8);
  assert.equal(await c.setRecording(GUIDS[0], true), true);
  assert.equal(qvr.camera(GUIDS[0]).rec_state, 'RECORDING');
  assert.equal(await c.setRecording(GUIDS[0], false), true);
  assert.equal(qvr.camera(GUIDS[0]).rec_state, 'NOT_RECORDING');
  assert.deepEqual(qvr.calls.at(-1), {
    method: 'PUT',
    path: `/qvrpro/camera/mrec/${GUIDS[0]}/stop`,
  });
  await assert.rejects(c.snapshot('00FF'), { kind: ERROR_KINDS.NOT_FOUND });
});

test('a recording refused for lack of rights is a permission error', async () => {
  const qvr = new FakeQvr();
  qvr.permission = false;
  const c = client(qvr);
  await assert.rejects(c.setRecording(GUIDS[0], true), { kind: ERROR_KINDS.PERMISSION });
});

test('a missing right asked again on the same session does not log in again', async () => {
  const qvr = new FakeQvr();
  qvr.permission = false;
  const c = client(qvr);
  await c.listCameras();
  for (let i = 0; i < 3; i += 1) {
    await assert.rejects(c.setRecording(GUIDS[0], false), { kind: ERROR_KINDS.PERMISSION });
  }
  assert.equal(qvr.logins.length, 2, 'one login to check the session, not one per call');
  assert.equal((await c.listCameras()).length, 3, 'the session still serves the rest');
  c.reset();
  qvr.permission = true;
  assert.equal(await c.setRecording(GUIDS[0], false), true);
});

test('errors never carry the session id nor the password', async () => {
  const qvr = new FakeQvr();
  const c = client(qvr);
  await c.listCameras();
  qvr.down = true;
  const err = await c.listCameras().catch((error) => error);
  assert.equal(err.kind, ERROR_KINDS.NETWORK);
  assert.match(err.message, /does not answer \(ECONNREFUSED\)/);
  assert.doesNotMatch(err.message, /sid|Secret/);
});

test('something that is not QVR Pro is a protocol error', async () => {
  const c = new QvrClient({
    origin: 'http://192.0.2.10:8080',
    username: USERNAME,
    password: PASSWORD,
    request: async () => ({ status: 200, headers: {}, body: Buffer.from('<html>router</html>') }),
  });
  await assert.rejects(c.listCameras(), { kind: ERROR_KINDS.PROTOCOL });
});
