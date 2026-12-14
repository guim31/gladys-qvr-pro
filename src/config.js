// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

import { DEFAULT_PORT, parseServer } from './qvr/client.js';

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Seconds between two images of a camera sent to Gladys (`snapshot_interval`).
// "0": never on a timer, only when Gladys or a scene asks.
export const SNAPSHOT_INTERVALS = ['0', '10', '30', '60', '300', '900'];

export const DEFAULT_CONFIG = {
  host: '',
  port: DEFAULT_PORT,
  https: false,
  username: '',
  password: '',
  snapshot_interval: '60',
  cameras: '',
  language: 'fr',
};

/**
 * The cameras to import: channel numbers as QVR Pro shows them (1, 2, …),
 * separated by commas, spaces or semicolons; ranges (`1-4`) accepted. Empty:
 * every camera. Returns null for "every camera", a Set otherwise, and the
 * parts it did not understand.
 */
export function parseChannels(raw) {
  const text = String(raw ?? '').trim();
  if (!text) {
    return { channels: null, invalid: [] };
  }
  const channels = new Set();
  const invalid = [];
  for (const part of text.split(/[\s,;]+/).filter(Boolean)) {
    const range = /^(\d{1,3})(?:-(\d{1,3}))?$/.exec(part);
    const from = range ? Number(range[1]) : NaN;
    const to = range?.[2] ? Number(range[2]) : from;
    if (!range || from < 1 || to < from || to - from > 255) {
      invalid.push(part);
      continue;
    }
    for (let channel = from; channel <= to; channel += 1) {
      channels.add(channel);
    }
  }
  return { channels: channels.size > 0 ? channels : null, invalid };
}

const bool = (value) => value === true || value === 'true' || value === 1 || value === '1';

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const host = String(source.host ?? DEFAULT_CONFIG.host).trim();
  const portNumber = Number(source.port ?? DEFAULT_CONFIG.port);
  const port = Number.isInteger(portNumber) && portNumber > 0 ? portNumber : DEFAULT_CONFIG.port;
  const https = bool(source.https);
  const username = String(source.username ?? '').trim();
  const password = typeof source.password === 'string' ? source.password : '';
  const server = parseServer({ host, port, https });
  const interval = String(source.snapshot_interval ?? DEFAULT_CONFIG.snapshot_interval);
  const { channels, invalid } = parseChannels(source.cameras);
  return {
    host,
    port,
    https,
    server,
    username,
    password,
    complete: Boolean(server) && username !== '' && password !== '',
    snapshotSeconds: Number(
      SNAPSHOT_INTERVALS.includes(interval) ? interval : DEFAULT_CONFIG.snapshot_interval,
    ),
    channels,
    invalidChannels: invalid,
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}

/** What identifies a connection: a change of one of them means a new client. */
export const connectionKey = (config) =>
  JSON.stringify([config.server?.origin ?? null, config.username, config.password]);
