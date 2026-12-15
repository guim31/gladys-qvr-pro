// -----------------------------------------------------------------------------
// QVR Pro (and QVR Elite) client, as the Python library pyqvrpro (MIT, used by
// the Home Assistant `qvr_pro` integration) speaks to it:
//
//   flavour   GET  /qvrentry                        -> { "is_qvp": "no" } on QVR Elite
//   login     POST /cgi-bin/authLogin.cgi  user=…&pwd=<base64 of the password>&serviceKey=1
//             -> XML <QDocRoot> with authPassed 1 and authSid; refused: authPassed 0.
//             An account with 2-step verification answers need_2sv / force_2sv.
//             404 there: the same request on /<flavour>/authLogin.cgi.
//   cameras   GET  /<flavour>/camera/list?sid=…&ver=1.1.0
//             -> { "datas": [{ guid, channel_index, name, brand, model,
//                  status, rec_state, … }], "success": "true" }
//   image     GET  /<flavour>/camera/snapshot/<guid>?sid=…&ver=1.1.0 -> image/jpeg
//   record    PUT  /<flavour>/camera/mrec/<guid>/start|stop?sid=…&ver=1.1.0
//             -> { "success": true }
//
// The password goes in base64, not encrypted: the documentation recommends
// HTTPS. pyqvrpro sends the login as a GET (password in the query string, so
// in the access log of the NAS); the QTS login takes the same fields in a
// POST, as guim31/gladys-qnap does: tried first, GET only if POST is refused.
//
// A refused password, a 2-step account or a missing right is never tried
// again on a timer: QTS blocks an address after a few failed logins (IP
// access protection), and every login is a line of the NAS connection log.
// The client stops until `reset()` (new configuration, "Check the
// connection"). The session id travels in every URL: never log a URL.
// -----------------------------------------------------------------------------

import { httpRequest } from './http.js';
import { XmlError, parseQDoc, text } from './xml.js';

export const API_VERSION = '1.1.0';
export const DEFAULT_PORT = 8080;

export const ERROR_KINDS = {
  NETWORK: 'network',
  AUTH: 'auth',
  TWO_STEP: 'twoStep',
  PERMISSION: 'permission',
  PROTOCOL: 'protocol',
  NOT_FOUND: 'notFound',
};

// What stops the client until the user acts.
const BLOCKING = new Set([ERROR_KINDS.AUTH, ERROR_KINDS.TWO_STEP]);

export class QvrError extends Error {
  constructor(message, { kind = ERROR_KINDS.PROTOCOL, status, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = 'QvrError';
    this.kind = kind;
    this.status = status;
  }
}

/**
 * The server address from the configuration: a host name or IP, or a URL
 * whose scheme and port win over the `https` and `port` settings. Null when it
 * cannot be understood or carries credentials (they belong to their fields).
 */
export function parseServer({ host, port = DEFAULT_PORT, https = false } = {}) {
  let raw = String(host ?? '').trim();
  if (!raw) {
    return null;
  }
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
    raw = `${https ? 'https' : 'http'}://${raw}`;
  }
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    !url.hostname
  ) {
    return null;
  }
  if (!url.port) {
    const number = Number(port);
    if (!Number.isInteger(number) || number < 1 || number > 65535) {
      return null;
    }
    url.port = String(number);
  }
  // A default port disappears from `url.port`: say it anyway in the label.
  const portText = url.port || (url.protocol === 'https:' ? '443' : '80');
  const origin = `${url.protocol}//${url.hostname.includes(':') ? `[${url.hostname.replace(/^\[|\]$/g, '')}]` : url.hostname}:${portText}`;
  return { origin, label: origin };
}

const flag = (doc, name) => text(doc, name) === '1';
const twoStep = (doc) => flag(doc, 'need_2sv') || flag(doc, 'force_2sv');

/** The QTS answer of a response, or null (not 200, not the QTS XML). */
function qdocOf(response) {
  if (response.status !== 200) {
    return null;
  }
  try {
    return parseQDoc(response.body.toString('utf8'));
  } catch (err) {
    if (err instanceof XmlError) {
      return null;
    }
    throw err;
  }
}

function parseJson(body) {
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    return null;
  }
}

const isJpeg = (body) => body.length > 3 && body[0] === 0xff && body[1] === 0xd8;

const isTrue = (value) => value === true || value === 'true' || value === 1 || value === '1';

/** An answer that says the session is gone (or was never good enough). */
function saysUnauthorized(response) {
  if (response.status === 401 || response.status === 403) {
    return true;
  }
  const head = response.body.subarray(0, 4096).toString('utf8');
  if (/<authPassed>\s*(<!\[CDATA\[)?\s*0/.test(head)) {
    return true;
  }
  const json = parseJson(response.body);
  const message = json && typeof json === 'object' ? String(json.message ?? json.error ?? '') : '';
  return /sid|session|auth|login|permission/i.test(message);
}

export class QvrClient {
  /**
   * @param {object} options
   * @param {string} options.origin `http(s)://host:port`
   * @param {string} options.username
   * @param {string} options.password
   * @param {boolean} [options.insecure] accept a self-signed certificate
   * @param {Function} [options.request] the HTTP seam (tests)
   * @param {number} [options.timeoutMs]
   */
  constructor({ origin, username, password, insecure = false, request = httpRequest, timeoutMs }) {
    this.origin = origin;
    this.username = username;
    this.password = password;
    this.insecure = insecure;
    this.request = request;
    this.timeoutMs = timeoutMs ?? 15_000;
    this.prefix = null;
    this.sid = null;
    this.refused = null;
    this.loggingIn = null;
    // what -> the session on which it was found a missing right: asked again
    // on that same session, it is the same verdict, without a new login (a
    // timed image or stop would otherwise log in every time).
    this.denied = new Map();
  }

  get label() {
    return this.origin;
  }

  /** `qvrpro` or `qvrelite`, once known. */
  get flavour() {
    return this.prefix ? this.prefix.slice(1) : null;
  }

  /** Forget the session and a refused login: the user changed or checked something. */
  reset() {
    this.refused = null;
    this.sid = null;
    this.denied.clear();
  }

  async send(path, { method = 'GET', body, timeoutMs = this.timeoutMs } = {}) {
    try {
      return await this.request(`${this.origin}${path}`, {
        method,
        body,
        insecure: this.insecure,
        timeoutMs,
      });
    } catch (err) {
      // Only the code: the message of some errors holds the URL (session id).
      const code = err.code ?? err.name ?? 'error';
      const certificate = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS/i.test(code);
      throw new QvrError(
        certificate
          ? `QVR Pro at ${this.label}: the HTTPS certificate does not verify (${code})`
          : `QVR Pro at ${this.label} does not answer (${code})`,
        { kind: certificate ? ERROR_KINDS.PROTOCOL : ERROR_KINDS.NETWORK },
      );
    }
  }

  /** QVR Pro or QVR Elite: their paths differ (`/qvrpro/…`, `/qvrelite/…`). */
  async detect() {
    const response = await this.send('/qvrentry');
    const json = response.status === 200 ? parseJson(response.body) : null;
    this.prefix = json && json.is_qvp === 'no' ? '/qvrelite' : '/qvrpro';
  }

  /** Log in (once at a time); throws QvrError. */
  login() {
    if (this.refused) {
      return Promise.reject(this.refused);
    }
    this.loggingIn ??= this.doLogin().finally(() => {
      this.loggingIn = null;
    });
    return this.loggingIn;
  }

  async doLogin() {
    this.sid = null;
    await this.detect();
    const form = new URLSearchParams({
      user: this.username,
      pwd: Buffer.from(this.password, 'utf8').toString('base64'),
      serviceKey: '1',
    }).toString();
    const doc =
      (await this.loginAt('/cgi-bin/authLogin.cgi', form)) ??
      (await this.loginAt(`${this.prefix}/authLogin.cgi`, form));
    if (!doc) {
      throw new QvrError(`Something answers at ${this.label}, but not a QNAP login`, {
        kind: ERROR_KINDS.PROTOCOL,
      });
    }
    if (twoStep(doc)) {
      throw this.refuse(
        new QvrError('This account uses 2-step verification', { kind: ERROR_KINDS.TWO_STEP }),
      );
    }
    const sid = text(doc, 'authSid');
    if (!flag(doc, 'authPassed') || !sid) {
      throw this.refuse(
        new QvrError('QVR Pro refused the user name or the password', { kind: ERROR_KINDS.AUTH }),
      );
    }
    this.sid = sid;
  }

  /**
   * One login endpoint: POST first (the password stays out of the access
   * log), then GET as pyqvrpro does when the POST is not understood, or when
   * it passes without a session id (some QTS 4.5, seen by qnapstats). A
   * refusal is never repeated: each one counts for the IP access protection.
   */
  async loginAt(path, form) {
    const post = qdocOf(await this.send(path, { method: 'POST', body: form }));
    if (post && !(flag(post, 'authPassed') && !text(post, 'authSid') && !twoStep(post))) {
      return post;
    }
    return qdocOf(await this.send(`${path}?${form}`)) ?? post;
  }

  refuse(err) {
    if (BLOCKING.has(err.kind)) {
      this.refused = err;
    }
    return err;
  }

  /**
   * A request with the session; logs in first, and once again when the
   * answer says the session is gone (`accept` false). A second refusal is a
   * missing right, not a wrong password.
   */
  async call(method, path, accept, what) {
    if (!this.sid) {
      await this.login();
    }
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const query = new URLSearchParams({ sid: this.sid, ver: API_VERSION });
      const response = await this.send(`${this.prefix}${path}?${query}`, { method });
      if (response.status === 404) {
        throw new QvrError(`${what}: not found on QVR Pro`, {
          kind: ERROR_KINDS.NOT_FOUND,
          status: 404,
        });
      }
      const value = response.status === 200 ? accept(response) : undefined;
      if (value !== undefined) {
        return value;
      }
      if (!saysUnauthorized(response)) {
        throw new QvrError(`${what}: unexpected answer (HTTP ${response.status})`, {
          kind: ERROR_KINDS.PROTOCOL,
          status: response.status,
        });
      }
      if (attempt === 0 && this.denied.get(what) !== this.sid) {
        await this.login();
        continue;
      }
      this.denied.set(what, this.sid);
      throw new QvrError(`${what}: the account may not do this (Surveillance rights)`, {
        kind: ERROR_KINDS.PERMISSION,
        status: response.status,
      });
    }
    throw new QvrError(`${what}: unexpected answer`);
  }

  /** The cameras (channels) of QVR Pro, as it describes them. */
  listCameras() {
    return this.call(
      'GET',
      '/camera/list',
      (response) => {
        const json = parseJson(response.body);
        return Array.isArray(json?.datas) ? json.datas : undefined;
      },
      'Camera list',
    );
  }

  /** The current JPEG image of a camera, as QVR Pro sends it (full size). */
  snapshot(guid) {
    return this.call(
      'GET',
      `/camera/snapshot/${encodeURIComponent(guid)}`,
      (response) => (isJpeg(response.body) ? response.body : undefined),
      'Camera image',
    );
  }

  /** Start or stop the manual recording of a camera. */
  setRecording(guid, on) {
    return this.call(
      'PUT',
      `/camera/mrec/${encodeURIComponent(guid)}/${on ? 'start' : 'stop'}`,
      (response) => {
        const json = parseJson(response.body);
        return json && isTrue(json.success) ? true : undefined;
      },
      on ? 'Start of the recording' : 'End of the recording',
    );
  }
}

/** What the camera list says of one camera, in plain values. */
export function describeCamera(item) {
  const guid = String(item?.guid ?? '').trim();
  if (!guid) {
    return null;
  }
  const index = Number(item.channel_index);
  return {
    guid,
    channel: Number.isInteger(index) && index >= 0 ? index + 1 : null,
    name: String(item.name ?? '').trim(),
    brand: String(item.brand ?? '').trim(),
    model: String(item.model ?? '').trim(),
    online: onlineOf(item.status),
    recording: recordingOf(item.rec_state),
  };
}

/**
 * Whether QVR Pro reaches the camera, from its `status`. Seen in real
 * answers: NVR_CAM_CONNECT_IDLE (camera list) and NVR_CAM_CONNECTED (stream
 * list), both connected. The other values are not documented: a word of
 * failure means offline, a word of connection online, anything else unknown
 * (null: nothing changes).
 */
export function onlineOf(status) {
  const value = String(status ?? '').toUpperCase();
  if (
    /DISCONNECT|FAIL|LOST|ERR|OFFLINE|NOT_?CONN|UNREACH|ABNORMAL|TIMEOUT|NO_?SIGNAL/.test(value)
  ) {
    return false;
  }
  if (/CONNECT|ONLINE|STREAM|RECORD/.test(value)) {
    return true;
  }
  return null;
}

/**
 * Whether the camera records, from `rec_state`. Seen: NOT_RECORDING. Anything
 * else that speaks of recording (RECORDING, MANUAL_RECORDING…) means it does;
 * an empty or unknown value is unknown.
 */
export function recordingOf(state) {
  const value = String(state ?? '').toUpperCase();
  if (!value) {
    return null;
  }
  if (/NOT_?REC|NO_?REC|STOP|IDLE/.test(value)) {
    return false;
  }
  if (/REC/.test(value)) {
    return true;
  }
  return null;
}
