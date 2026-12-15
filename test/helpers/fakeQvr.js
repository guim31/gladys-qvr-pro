// -----------------------------------------------------------------------------
// An in-memory QVR Pro, answering as pyqvrpro's recordings show
// (test/fixtures/qvr): the QTS login in XML, the camera list in JSON, JPEG
// snapshots, the manual recording. It replaces the HTTP seam
// (src/qvr/http.js): `fake.request(url, options)`.
//
// Built by hand (no public recording): `/qvrentry`, an expired session
// (`expiredAnswer`: HTTP 401, or a 200 JSON message), an offline camera
// (`NVR_CAM_DISCONNECTED`), a recording one (`RECORDING`).
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { smallJpeg } from './jpeg.js';

const fixture = (name) => readFileSync(new URL(`../fixtures/qvr/${name}`, import.meta.url), 'utf8');

export const USERNAME = 'gladys';
export const PASSWORD = 'Qvr-Secret-42';
export const LIST = JSON.parse(fixture('camera-list.json'));
export const GUIDS = LIST.datas.map((camera) => camera.guid);

const LOGIN_OK = fixture('login.xml');
const LOGIN_REFUSED = fixture('login-refused.xml');

const json = (status, value) => ({
  status,
  headers: { 'content-type': 'application/json' },
  body: Buffer.from(JSON.stringify(value)),
});

export class FakeQvr {
  constructor({ flavour = 'qvrpro', password = PASSWORD } = {}) {
    this.flavour = flavour;
    this.password = password;
    this.cameras = structuredClone(LIST.datas);
    this.sessions = new Set();
    this.counter = 0;
    this.down = false;
    this.twoStep = false;
    this.permission = true;
    this.expiredAnswer = 'http401';
    this.image = smallJpeg(64, 36, 90);
    this.logins = [];
    this.calls = [];
    this.request = (url, options) => this.handle(url, options);
  }

  camera(guid) {
    return this.cameras.find((camera) => camera.guid === guid);
  }

  /** Every session ends (QTS timeout, NAS restart). */
  expireSessions() {
    this.sessions.clear();
  }

  async handle(url, { method = 'GET', body } = {}) {
    if (this.down) {
      const error = new Error(`connect ECONNREFUSED ${new URL(url).host}`);
      error.code = 'ECONNREFUSED';
      throw error;
    }
    const target = new URL(url);
    const path = target.pathname;
    this.calls.push({ method, path });
    if (path === '/qvrentry') {
      return json(200, { is_qvp: this.flavour === 'qvrpro' ? 'yes' : 'no' });
    }
    if (path === '/cgi-bin/authLogin.cgi') {
      return this.login(method === 'POST' ? new URLSearchParams(body) : target.searchParams);
    }
    const prefix = `/${this.flavour}/`;
    if (!path.startsWith(prefix)) {
      return { status: 404, headers: {}, body: Buffer.from('Not found') };
    }
    const sid = target.searchParams.get('sid');
    if (!this.sessions.has(sid)) {
      return this.expiredAnswer === 'http401'
        ? { status: 401, headers: {}, body: Buffer.from('') }
        : json(200, { success: 'false', message: 'Invalid sid, please login again' });
    }
    const rest = path.slice(prefix.length);
    if (rest === 'camera/list' && method === 'GET') {
      return json(200, { datas: this.cameras, success: 'true', total_channel_num: 3 });
    }
    let match = /^camera\/snapshot\/([0-9A-F]+)$/.exec(rest);
    if (match && method === 'GET') {
      if (!this.camera(match[1])) {
        return { status: 404, headers: {}, body: Buffer.from('') };
      }
      return { status: 200, headers: { 'content-type': 'image/jpeg' }, body: this.image };
    }
    match = /^camera\/mrec\/([0-9A-F]+)\/(start|stop)$/.exec(rest);
    if (match && method === 'PUT') {
      const camera = this.camera(match[1]);
      if (!camera) {
        return { status: 404, headers: {}, body: Buffer.from('') };
      }
      if (!this.permission) {
        return json(200, { success: false, message: 'Insufficient permission.' });
      }
      camera.rec_state = match[2] === 'start' ? 'RECORDING' : 'NOT_RECORDING';
      return json(200, JSON.parse(fixture('mrec.json')));
    }
    return { status: 404, headers: {}, body: Buffer.from('') };
  }

  login(params) {
    const user = params.get('user');
    const password = Buffer.from(params.get('pwd') ?? '', 'base64').toString('utf8');
    this.logins.push(user);
    const ok = user === USERNAME && password === this.password && params.get('serviceKey') === '1';
    if (!ok) {
      return {
        status: 200,
        headers: { 'content-type': 'text/xml' },
        body: Buffer.from(LOGIN_REFUSED),
      };
    }
    if (this.twoStep) {
      const xml = LOGIN_REFUSED.replace(
        '<errorValue>',
        '<need_2sv><![CDATA[1]]></need_2sv><errorValue>',
      );
      return { status: 200, headers: { 'content-type': 'text/xml' }, body: Buffer.from(xml) };
    }
    this.counter += 1;
    const sid = `sid${this.counter.toString().padStart(5, '0')}`;
    this.sessions.add(sid);
    return {
      status: 200,
      headers: { 'content-type': 'text/xml' },
      body: Buffer.from(LOGIN_OK.replace('SESSIONID', sid)),
    };
  }
}
