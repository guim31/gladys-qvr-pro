# QNAP QVR Pro for Gladys Assistant

An external integration for [Gladys Assistant](https://gladysassistant.com)
that brings the cameras of **QNAP QVR Pro** (and QVR Elite), the video
surveillance app of QNAP NAS, into Gladys, **locally**.

> **Developed without the hardware: feedback welcome.** Written from the API
> calls and the recorded answers of [pyqvrpro](https://github.com/oblogic7/pyqvrpro)
> (the library of the Home Assistant `qvr_pro` integration) and tested against
> a simulated QVR Pro, without a QNAP NAS. Please report what works and what
> does not in the [issues](https://github.com/guim31/gladys-qvr-pro/issues).

## Features

- One Gladys **camera** per QVR Pro camera, named as in QVR Pro, with its
  **image** (QVR Pro sends full-size snapshots: the integration makes them
  smaller than the 150 KB Gladys takes, without any native library).
- **Recording**: whether QVR Pro records the camera now, and a switch that
  starts or stops a **manual recording** in QVR Pro (a recording schedule of
  QVR Pro is never stopped).
- **Online**: the device badge (local or unreachable) and the scene trigger
  **QVR Pro: camera offline**, also fired when QVR Pro stops answering.
- Scene actions **QVR Pro: record for a while** (stops by itself, even after a
  restart) and **QVR Pro: refresh the image**.
- The **QVR Pro camera** dashboard widget: image, recording and online states,
  record and new image buttons, each one can be hidden.
- Cameras to import chosen by channel number; image refresh from 10 s to
  15 min, or only when asked.
- English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1 or later.
- A QNAP NAS with QVR Pro or QVR Elite, reachable from Gladys.
- A QVR Pro user for Gladys, with the rights on the cameras, without 2-step
  verification.

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter
   `https://github.com/guim31/gladys-qvr-pro`.
2. Enter the address of the NAS, its web port (8080 by default), HTTPS or not,
   and the user and password.
3. Add the cameras from the **Discovery** tab.

The full guide: [English](docs/en.md), [français](docs/fr.md),
[Deutsch](docs/de.md), [español](docs/es.md).

## How it works

- **Login**: the QTS login `/cgi-bin/authLogin.cgi` (password in base64), as a
  POST, then as a GET like pyqvrpro if the POST is not understood. QVR Elite is
  recognized by `/qvrentry` and uses `/qvrelite/…` paths.
- **Reads**: `/qvrpro/camera/list` every 30 seconds (name, `status`,
  `rec_state`), `/qvrpro/camera/snapshot/<guid>` for the images.
- **Commands**: `PUT /qvrpro/camera/mrec/<guid>/start|stop`.
- An expired session is renewed once per request; a refused password, a 2-step
  account or a missing right is never retried on a timer (QTS blocks an
  address after a few failed logins), only after a new configuration or
  "Check the connection".
- Devices are published with `should_poll: false`: the container reads QVR Pro
  on its own timer and publishes only the changes, with a heartbeat every
  12 hours.

## Limits

- No live video and no motion events: the API gives images and the recording
  state only.
- Only two values of the camera states are known from real answers
  (`NVR_CAM_CONNECT_IDLE`, `NOT_RECORDING`); the others are guessed by their
  words (fail, disconnect… offline; recording… recording).
- What QVR Pro answers to an expired session is not documented: an HTTP 401 or
  403, a QTS `authPassed 0` or a message about the session or login are taken
  as such.
- Switching recording off ends a manual recording only.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests use the fake Gladys of the SDK (`@gladysassistant/integration-sdk/testing`)
and an in-memory QVR Pro (`test/helpers/fakeQvr.js`) built on the recorded
answers of `test/fixtures/qvr`. See [`CLAUDE.md`](CLAUDE.md) for the project
rules.

### Releasing

Describe each change under `## [Unreleased]` in
[`CHANGELOG.md`](CHANGELOG.md), then **Actions → Release → Run workflow**
(`patch`, `minor` or `major`): the workflow bumps the version everywhere, moves
the changelog section, tags, builds the multi-arch image to `ghcr.io` and
publishes the GitHub Release.

> A hand-pushed tag (`git tag v1.2.3 && git push --tags`) triggers the same
> build and Release, but does **not** bump anything: update `version` in
> `package.json` and in `gladys-assistant-integration.json` (with the
> `docker_image` tag) and commit it before tagging.

## Credits

- [pyqvrpro](https://github.com/oblogic7/pyqvrpro) (MIT, Matt Snyder): the API
  calls, and the recorded answers reused, anonymized, as test fixtures; the
  Home Assistant [`qvr_pro`](https://www.home-assistant.io/integrations/qvr_pro/)
  integration (Apache 2.0) that uses it.
- The QTS login and its XML reader come from
  [gladys-qnap](https://github.com/guim31/gladys-qnap); the snapshot reduction
  (a small scaled JPEG decoder and [jpeg-js](https://github.com/jpeg-js/jpeg-js),
  BSD-3-Clause) from [gladys-shinobi](https://github.com/guim31/gladys-shinobi),
  after gladys-ezviz and gladys-unifi-protect.
- Cover: the official QNAP logo, from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Qnap_Logo_2004.svg)
  (public domain, QNAP Systems, Inc.), used to identify the product the
  integration works with.

## Disclaimer

This project is not affiliated with, endorsed or sponsored by QNAP. QNAP and
QVR Pro are trademarks of QNAP Systems, Inc.

## License

Apache-2.0 — see [`LICENSE`](LICENSE).
