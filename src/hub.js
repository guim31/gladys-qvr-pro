// -----------------------------------------------------------------------------
// The QVR Pro hub: one server, its cameras, and everything Gladys sees of
// them.
//
// The camera list is read every 30 seconds (devices published with
// should_poll: false, Gladys#3198): names, cameras added or removed, whether
// QVR Pro reaches each camera (transport badge, "Camera offline" trigger) and
// whether it records (the `recording` feature). An image goes every
// `snapshot_interval` to each camera added in Gladys, and whenever Gladys,
// the widget or a scene asks.
//
// States go through publishChangedStates (only what changed, a heartbeat
// every 12 h so a quiet value never looks stale).
// -----------------------------------------------------------------------------

import { createHash } from 'node:crypto';
import { createLogger } from '@gladysassistant/integration-sdk';
import { connectionKey } from './config.js';
import { FEATURE_KEYS, buildDevice, deviceIds, deviceName, featureKeyOf } from './devices.js';
import { asCameraImage, fitJpeg } from './image.js';
import { ERROR_KINDS, QvrClient, describeCamera } from './qvr/client.js';
import { ACTION_TEXT, ActionFailure, CONNECTION_TEXT, errorText, reportMessage } from './texts.js';

const logger = createLogger({ name: 'qvr-pro' });

export const WIDGET_KEY = 'camera';
export const TRIGGERS = { OFFLINE: 'camera_offline' };
// Durations offered by "Record for a while", in minutes.
export const CLIP_MINUTES = ['1', '2', '5', '10', '30', '60'];

export const DEFAULT_TIMINGS = {
  listMs: 30 * 1000,
  // How often the image timer looks for a camera due for an image.
  imageTickMs: 5000,
  // 12 images a minute per camera at most (the core's bound).
  minImageSpacingMs: 5000,
  // After a command, the list is read again once QVR Pro had time to apply it.
  settleMs: 5000,
  heartbeatMs: 12 * 60 * 60 * 1000,
  // Camera lists failed in a row before QVR Pro is said down (and its
  // cameras offline): one lost answer is not an outage.
  outageAfter: 2,
};

// How old the last image may be to stand in for a fresh one.
const STALE_IMAGE_MS = 5 * 60 * 1000;
// Server states that are an outage (cameras lost: "Camera offline").
const OUTAGES = new Set([ERROR_KINDS.NETWORK, ERROR_KINDS.PROTOCOL]);

export class QvrHub {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK's fake)
   * @param {object} options.store /data persistence (src/store.js)
   * @param {Function} [options.request] the HTTP seam (tests)
   * @param {boolean} [options.timers] run the periodic timers
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   * @param {() => number} [options.now] the clock
   */
  constructor({ gladys, store, request, timers = true, timings = {}, now = Date.now }) {
    this.gladys = gladys;
    this.store = store;
    this.request = request;
    this.useTimers = timers;
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.now = now;
    this.config = null;
    this.client = null;
    this.clientKey = null;
    this.cameras = new Map();
    // null (not tried yet), 'ok', 'noConfig', or an error kind of the client.
    this.server = null;
    this.failures = 0;
    this.publishedDevicesKey = null;
    // guid -> when the timed recording ends (ms).
    this.stops = {};
    // guids whose timed stop failed already (logged once).
    this.stopFailing = new Set();
    this.pending = new Set();
    this.timers = [];
    this.settleTimer = null;
    this.stopped = false;
    this.generation = 0;
  }

  // --- Lifecycle ---------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    this.stops = saved.stops && typeof saved.stops === 'object' ? { ...saved.stops } : {};
    this.applyConfig(config);
    logger.info(
      this.client
        ? `Starting with QVR Pro at ${this.client.label}`
        : 'No complete QVR Pro configuration (address, user name, password)',
    );
    await this.refresh();
    this.startTimers();
  }

  /** Gladys came back: re-send what it may have lost. */
  async resync(config) {
    this.applyConfig(config);
    this.publishedDevicesKey = null;
    for (const device of this.gladys.devices ?? []) {
      this.gladys.forgetPublishedStates(device.external_id);
    }
    await this.refresh();
    await this.publishTransports();
  }

  async reconfigure(config) {
    this.applyConfig(config);
    this.publishedDevicesKey = null;
    await this.refresh();
    this.startTimers();
  }

  applyConfig(config) {
    this.config = config;
    const key = connectionKey(config);
    if (key === this.clientKey) {
      return;
    }
    this.clientKey = key;
    this.generation += 1;
    this.cameras.clear();
    // The cameras already added in Gladys, known before QVR Pro answers: they
    // can be said unreachable when it never does.
    for (const device of this.gladys.devices ?? []) {
      const param = (device.params ?? []).find((item) => item.name === 'QVR_CAMERA_GUID');
      if (param?.value) {
        this.cameras.set(param.value, { ...this.newCamera(param.value), name: device.name });
      }
    }
    this.server = null;
    this.failures = 0;
    this.publishedDevicesKey = null;
    this.client = config.complete
      ? new QvrClient({
          origin: config.server.origin,
          username: config.username,
          password: config.password,
          // A QNAP NAS serves a self-signed certificate by default.
          insecure: true,
          request: this.request,
        })
      : null;
  }

  startTimers() {
    this.clearTimers();
    if (!this.useTimers || this.stopped) {
      return;
    }
    this.timers.push(
      setInterval(() => this.track(this.refresh()), this.timings.listMs),
      setInterval(() => this.track(this.imageTick()), this.timings.imageTickMs),
    );
    for (const timer of this.timers) {
      timer.unref?.();
    }
  }

  clearTimers() {
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
    clearTimeout(this.settleTimer);
    this.settleTimer = null;
  }

  /** Keep a background task, so stop() and the tests can wait for it. */
  track(promise) {
    const task = Promise.resolve(promise).catch((err) => logger.debug(err.message));
    this.pending.add(task);
    task.finally(() => this.pending.delete(task));
    return task;
  }

  async idle() {
    while (this.pending.size > 0) {
      await Promise.all([...this.pending]);
    }
  }

  async stop() {
    this.stopped = true;
    this.clearTimers();
    await this.idle();
    clearTimeout(this.settleTimer);
    await this.store.flush();
  }

  // --- Camera list -------------------------------------------------------------

  /** Read the camera list; publish what changed. One read at a time. */
  refresh() {
    const run = (this.refreshing ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.doRefresh(this.generation));
    this.refreshing = run;
    return run;
  }

  rediscover() {
    this.publishedDevicesKey = null;
    return this.refresh();
  }

  async doRefresh(generation) {
    if (!this.client) {
      await this.setServer('noConfig');
      return;
    }
    let list;
    try {
      list = await this.client.listCameras();
    } catch (err) {
      if (generation !== this.generation) {
        return;
      }
      this.failures += 1;
      if (
        this.server === 'ok' &&
        OUTAGES.has(err.kind) &&
        this.failures < this.timings.outageAfter
      ) {
        logger.debug(`Cannot read the camera list: ${err.message}`);
        return;
      }
      await this.serverFailed(err);
      return;
    }
    if (generation !== this.generation) {
      return;
    }
    this.failures = 0;
    const seen = new Set();
    for (const item of list) {
      const info = describeCamera(item);
      if (!info || (this.config.channels && !this.config.channels.has(info.channel))) {
        continue;
      }
      seen.add(info.guid);
      let camera = this.cameras.get(info.guid);
      if (!camera) {
        camera = this.newCamera(info.guid);
        this.cameras.set(info.guid, camera);
      }
      camera.listed = true;
      Object.assign(camera, {
        name: info.name,
        brand: info.brand,
        model: info.model,
        channel: info.channel,
      });
      camera.status = info.online;
      if (info.recording !== null && info.recording !== camera.recording) {
        camera.recording = info.recording;
        this.requestWidgetRefresh();
      }
    }
    for (const [guid, camera] of [...this.cameras]) {
      if (!seen.has(guid)) {
        if (camera.listed) {
          logger.info(`Camera ${deviceName(camera)} is no longer imported from QVR Pro`);
        }
        // Its device stays in Gladys: no "local" badge left behind.
        await this.setOnline(camera, false, { quiet: true });
        this.cameras.delete(guid);
      }
    }
    await this.setServer('ok');
    await this.publishDevices();
    for (const camera of this.cameras.values()) {
      // A status that says neither: online, since QVR Pro lists the camera.
      await this.setOnline(camera, camera.status ?? true);
      await this.publishStates(camera);
    }
    await this.applyDueStops();
  }

  newCamera(guid) {
    return {
      guid,
      name: '',
      brand: '',
      model: '',
      channel: null,
      listed: false,
      status: null,
      online: null,
      recording: null,
      image: null,
      imageSeq: 0,
      lastPublishAt: 0,
    };
  }

  async serverFailed(err) {
    const state = err.kind;
    if (state !== this.server) {
      const line = err.message.includes(this.client.label)
        ? err.message
        : `QVR Pro at ${this.client.label}: ${err.message}`;
      if (state === ERROR_KINDS.NETWORK && this.server === 'ok') {
        logger.warn(line);
      } else {
        logger.error(line);
      }
    } else {
      logger.debug(err.message);
    }
    await this.setServer(state);
  }

  async setServer(state) {
    const previous = this.server;
    this.server = state;
    if (state === previous) {
      return;
    }
    if (state === 'ok' && previous && previous !== 'noConfig') {
      logger.info(`QVR Pro at ${this.client.label} answers again`);
    }
    if (state !== 'ok') {
      // QVR Pro down: its cameras are lost too ("Camera offline").
      for (const camera of this.cameras.values()) {
        await this.setOnline(camera, false, { quiet: !OUTAGES.has(state) });
      }
    }
    try {
      if (state === 'ok') {
        await this.gladys.setConnectionStatus(true);
      } else {
        await this.gladys.setConnectionStatus(false, CONNECTION_TEXT[state]);
      }
    } catch (err) {
      logger.debug(`Cannot send the connection status: ${err.message}`);
    }
  }

  // --- Devices -----------------------------------------------------------------

  ids(camera) {
    return deviceIds(this.gladys, camera.guid);
  }

  async publishDevices() {
    const devices = [...this.cameras.values()]
      .filter((camera) => camera.listed)
      .map((camera) => buildDevice(this.gladys, camera, this.config.language));
    // Republished when a camera appears, goes or is renamed: an upsert on the
    // devices already added, a new entry in the Discovery tab otherwise.
    const key = JSON.stringify(devices.map((device) => [device.external_id, device.name]));
    if (key === this.publishedDevicesKey) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.publishedDevicesKey = key;
      if (this.devicesFailing) {
        this.devicesFailing = false;
        logger.info('The cameras are published to Gladys again');
      }
    } catch (err) {
      // Tried again at the next reading of the list.
      if (!this.devicesFailing) {
        this.devicesFailing = true;
        logger.warn(`Cannot publish the cameras to Gladys: ${err.message}`);
      }
    }
  }

  isCreated(camera) {
    return Boolean(this.createdDevice(camera));
  }

  createdDevice(camera) {
    const externalId = this.ids(camera).device;
    return (this.gladys.devices ?? []).find((device) => device.external_id === externalId);
  }

  /** The name given in Gladys, else the one of QVR Pro. */
  displayName(camera) {
    return String(this.createdDevice(camera)?.name ?? '').trim() || deviceName(camera);
  }

  /** The camera behind a Gladys device external id, or null. */
  resolveDevice(externalId) {
    for (const camera of this.cameras.values()) {
      if (this.ids(camera).device === externalId) {
        return camera;
      }
    }
    return null;
  }

  /** The camera of an action, or an ActionFailure the user reads. */
  require(externalId) {
    if (!externalId) {
      throw new ActionFailure(ACTION_TEXT.pickCamera);
    }
    if (!this.client) {
      throw new ActionFailure(CONNECTION_TEXT.noConfig);
    }
    const camera = this.resolveDevice(externalId);
    if (!camera || !camera.listed) {
      throw new ActionFailure(
        this.server && this.server !== 'ok'
          ? CONNECTION_TEXT[this.server]
          : ACTION_TEXT.unknownCamera,
      );
    }
    return camera;
  }

  // --- States ------------------------------------------------------------------

  async publishStates(camera) {
    if (!this.isCreated(camera) || camera.recording === null) {
      return;
    }
    const states = [
      {
        device_feature_external_id: this.ids(camera).feature(FEATURE_KEYS.RECORDING),
        state: camera.recording ? 1 : 0,
      },
    ];
    try {
      // Only what changed; a value that never changes again every 12 h.
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      if (this.statesFailing) {
        this.statesFailing = false;
        logger.info('States are published to Gladys again');
      }
    } catch (err) {
      if (this.statesFailing) {
        logger.debug(`Cannot publish the states of ${deviceName(camera)}: ${err.message}`);
      } else {
        this.statesFailing = true;
        logger.warn(`Cannot publish the states of ${deviceName(camera)}: ${err.message}`);
      }
    }
  }

  async publishTransports(cameras = [...this.cameras.values()]) {
    const entries = cameras
      .filter((camera) => camera.online !== null && this.isCreated(camera))
      .map((camera) => ({
        external_id: this.ids(camera).device,
        transport: camera.online ? 'local' : 'unreachable',
      }));
    if (entries.length > 0) {
      await this.gladys.publishTransports(entries).catch((err) => logger.debug(err.message));
    }
  }

  /**
   * The user added a device: the states sent before were dropped by Gladys,
   * and so was the transport badge. Send them again, with an image.
   */
  async onDeviceCreated(device) {
    const camera = this.resolveDevice(device?.external_id);
    if (!camera) {
      return;
    }
    this.gladys.forgetPublishedStates(device.external_id);
    camera.lastPublishAt = 0;
    await this.publishStates(camera);
    await this.publishTransports([camera]);
    if (camera.online && this.server === 'ok') {
      await this.publishImage(camera);
    }
    this.requestWidgetRefresh();
  }

  onDeviceDeleted() {
    this.requestWidgetRefresh();
  }

  requestWidgetRefresh() {
    try {
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    } catch (err) {
      logger.debug(`Widget refresh refused: ${err.message}`);
    }
  }

  // --- Online / offline --------------------------------------------------------

  async setOnline(camera, online, { quiet = false } = {}) {
    if (camera.online === online) {
      return;
    }
    const was = camera.online;
    camera.online = online;
    const name = this.displayName(camera);
    if (online && was === false) {
      logger.info(`Camera ${name} is online again`);
    } else if (!online && was === true && !quiet) {
      logger.info(`Camera ${name} is offline`);
    }
    await this.publishTransports([camera]);
    this.requestWidgetRefresh();
    if (!online && was === true && !quiet && this.isCreated(camera)) {
      this.track(
        this.gladys.publishSceneEvent(TRIGGERS.OFFLINE, {
          camera: this.ids(camera).device,
          camera_name: name,
        }),
      );
    }
  }

  // --- Images ------------------------------------------------------------------

  /** Every few seconds: the cameras due for their periodic image. */
  async imageTick() {
    const every = this.config?.snapshotSeconds ?? 0;
    if (!this.client || this.server !== 'ok' || every <= 0) {
      return;
    }
    for (const camera of this.cameras.values()) {
      if (camera.online && this.now() - camera.lastPublishAt >= every * 1000) {
        await this.publishImage(camera);
      }
    }
  }

  /**
   * A JPEG Gladys keeps (≤ 150 KB as a data URI): the snapshot of QVR Pro,
   * made smaller in the container when it is too heavy (QVR Pro cannot be
   * asked for a smaller one).
   */
  async grab(camera) {
    const jpeg = await fitJpeg(await this.client.snapshot(camera.guid));
    camera.image = { jpeg, at: this.now() };
    camera.imageSeq += 1;
    return jpeg;
  }

  /** Send a fresh image to Gladys, at most one every 5 s per camera. */
  async publishImage(camera, { force = false } = {}) {
    if (!this.isCreated(camera) || !this.client) {
      return false;
    }
    const now = this.now();
    if (!force && now - camera.lastPublishAt < this.timings.minImageSpacingMs) {
      return false;
    }
    camera.lastPublishAt = now;
    try {
      const jpeg = await this.grab(camera);
      // The DEVICE external id: the core answers 404 to a feature's.
      await this.gladys.publishCameraImage(this.ids(camera).device, asCameraImage(jpeg));
      return true;
    } catch (err) {
      // 404: the camera is in private mode in Gladys; 429: too many.
      logger.debug(`Image of ${deviceName(camera)} not sent: ${err.message}`);
      if (force) {
        throw err;
      }
      return false;
    }
  }

  /** A fresh image for Gladys (dashboard, "show me the camera"): data URI. */
  async getImage(device) {
    const camera = this.require(device?.external_id);
    try {
      return asCameraImage(await this.grab(camera));
    } catch (err) {
      logger.debug(`No fresh image of ${deviceName(camera)}: ${err.message}`);
      if (!camera.image || this.now() - camera.image.at > STALE_IMAGE_MS) {
        throw new ActionFailure(err.kind ? errorText(err) : ACTION_TEXT.imageFailed);
      }
      return asCameraImage(camera.image.jpeg);
    }
  }

  /** "Refresh the image" (scene, widget): a new image to Gladys now. */
  async refreshImage(externalId) {
    const camera = this.require(externalId);
    try {
      if (this.isCreated(camera)) {
        await this.publishImage(camera, { force: true });
      } else {
        await this.grab(camera);
      }
    } catch (err) {
      throw new ActionFailure(err.kind ? errorText(err) : ACTION_TEXT.imageFailed);
    }
    this.requestWidgetRefresh();
    return ACTION_TEXT.imageSent;
  }

  /** The bytes behind an image key of the widget (raw base64). */
  thumbnail(key) {
    const match = /^cam-([0-9a-z]+)-[0-9a-z]+$/.exec(String(key));
    const camera = match
      ? [...this.cameras.values()].find((item) => imageTag(item) === match[1])
      : null;
    if (!camera?.image) {
      throw new Error(`Unknown image ${key}`);
    }
    // Already fit for Gladys (150 KB), well under the 300 KB of a widget image.
    return camera.image.jpeg.toString('base64');
  }

  // --- Commands ----------------------------------------------------------------

  /** The `recording` switch of the dashboard, or a scene's "Control a device". */
  async setValue(device, feature, value) {
    const camera = this.require(device?.external_id);
    if (featureKeyOf(feature?.external_id) !== FEATURE_KEYS.RECORDING) {
      throw new Error(`The feature ${feature?.external_id} cannot be set`);
    }
    await this.setRecording(camera, Number(value) === 1);
  }

  /**
   * Start or stop the manual recording of a camera; with `minutes`, stop it
   * by itself after that time (kept in /data across restarts).
   */
  async setRecording(camera, on, { minutes, quiet = false } = {}) {
    try {
      await this.client.setRecording(camera.guid, on);
    } catch (err) {
      const line = `Manual recording of ${deviceName(camera)} refused: ${err.message}`;
      if (quiet) {
        logger.debug(line);
      } else {
        logger.warn(line);
      }
      throw new ActionFailure(errorText(err));
    }
    logger.info(
      `Manual recording of ${deviceName(camera)} ${on ? 'started' : 'stopped'}${
        minutes ? ` for ${minutes} min` : ''
      }`,
    );
    if (on && minutes) {
      this.stops[camera.guid] = this.now() + minutes * 60 * 1000;
    } else {
      delete this.stops[camera.guid];
    }
    this.track(this.store.save({ stops: this.stops }));
    camera.recording = on;
    await this.publishStates(camera);
    this.requestWidgetRefresh();
    this.settle();
    return on ? ACTION_TEXT.started : ACTION_TEXT.stopped;
  }

  /** Read the list again a moment after a command: QVR Pro says what it does. */
  settle() {
    if (!this.useTimers || this.stopped) {
      return;
    }
    clearTimeout(this.settleTimer);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = null;
      this.track(this.refresh());
    }, this.timings.settleMs);
    this.settleTimer.unref?.();
  }

  /** The timed recordings whose time is up: stopped (checked at each list). */
  async applyDueStops() {
    const now = this.now();
    for (const [guid, at] of Object.entries(this.stops)) {
      if (at > now) {
        continue;
      }
      const camera = this.cameras.get(guid);
      if (!camera?.listed) {
        // Not imported any more: QVR Pro keeps recording; forget it.
        delete this.stops[guid];
        this.track(this.store.save({ stops: this.stops }));
        continue;
      }
      // Tried again at each list: the first failure is a warning, the next
      // ones debug lines, and the end of the failure one info line.
      const failing = this.stopFailing.has(guid);
      try {
        await this.setRecording(camera, false, { quiet: failing });
        if (failing) {
          this.stopFailing.delete(guid);
        }
      } catch {
        this.stopFailing.add(guid);
      }
    }
  }

  // --- Report ------------------------------------------------------------------

  /** "Check the connection": one more try of a refused login, then the report. */
  async testConnection() {
    if (!this.client) {
      throw new ActionFailure(CONNECTION_TEXT.noConfig);
    }
    this.client.reset();
    await this.refresh();
    if (this.server !== 'ok') {
      throw new ActionFailure(CONNECTION_TEXT[this.server] ?? CONNECTION_TEXT.protocol);
    }
    const cameras = [...this.cameras.values()].filter((camera) => camera.listed);
    logger.info(`Connection test: QVR Pro answers, ${cameras.length} camera(s)`);
    return reportMessage({
      product: this.client.flavour === 'qvrelite' ? 'QVR Elite' : 'QVR Pro',
      url: this.client.label,
      invalidChannels: this.config.invalidChannels,
      cameras: cameras.map((camera) => ({
        name: deviceName(camera),
        online: camera.online,
        recording: camera.recording,
      })),
    });
  }
}

/** A short tag of a camera for widget image keys (`[a-z0-9]`). */
export function imageTag(camera) {
  return createHash('sha1').update(camera.guid).digest('hex').slice(0, 12);
}
