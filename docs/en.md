# QNAP QVR Pro

Brings the cameras of **QNAP QVR Pro** (and QVR Elite), the video surveillance
app of QNAP NAS, into Gladys, **locally**: one Gladys camera per QVR Pro
camera with its image, whether QVR Pro records it, a switch for the manual
recording, and an alert when QVR Pro loses a camera. No cloud account,
nothing leaves your network.

> **Developed without the hardware: feedback welcome.** This integration was
> written from the QVR Pro API as the open-source library pyqvrpro (used by
> Home Assistant) speaks to it, with its recorded answers, and tested against a
> simulated QVR Pro, without a QNAP NAS at hand. If something does not work as
> described, open an issue on
> [github.com/guim31/gladys-qvr-pro/issues](https://github.com/guim31/gladys-qvr-pro/issues).

This integration is not affiliated with QNAP. QNAP and QVR Pro are trademarks
of QNAP Systems, Inc.

## What you need

- A QNAP NAS running **QVR Pro** or **QVR Elite** (QVR Pro Client or the web
  interface work), reachable from Gladys on your network.
- A **user for Gladys** in QVR Pro, with the rights on the cameras (live view,
  and recording if you want to start one from Gladys). Its account must not
  use 2-step verification: the integration cannot type a code.
- Gladys 5.1 or later.

## Set up

### Settings

- **Address of the NAS**: its IP address or name, e.g. `192.168.1.20`. A full
  address such as `https://192.168.1.20:443` works too: its scheme and port
  win over the two settings below.
- **Port**: the port of the NAS web interface, 8080 by default (443 or 8081
  with HTTPS, depending on your settings).
- **Use HTTPS**: recommended, the password only travels encoded (base64), not
  encrypted, without it. The self-signed certificate the NAS serves by default
  is accepted.
- **User name** and **Password**: the user created for Gladys.
- **Cameras to import**: channel numbers as QVR Pro shows them, e.g.
  `1, 3, 5-8`. Empty: every camera.
- **Image refresh**: how often the image of each camera added in Gladys is
  sent (10 s to 15 min, or "Only when asked": only when Gladys, the widget or a
  scene asks).
- **Language of the names**: the names given to the features when a camera
  is added (Image, Recording).

Then open the **Discovery** tab of the integration: one device per camera.

### Configuration actions

- **Check the connection**: logs in to QVR Pro again, even after a refused
  password, and lists the cameras imported, online and recording. The
  integration never tries a refused password again by itself: QTS blocks an
  address after a few failed logins. Correct the password and save, or use
  this button.

## The devices

Each camera of QVR Pro becomes a Gladys camera, named as in QVR Pro, with:

- **Image**: the camera image, shown by the camera box of the dashboard and
  sent by scenes and messages. QVR Pro sends a full-size image; when it is
  larger than the 150 KB Gladys takes, the integration makes it smaller.
- **Recording**: whether QVR Pro records this camera now (any recording:
  schedule, alarm or manual). Switch it on to start a **manual recording** in
  QVR Pro, off to stop it. Switching off only ends a manual recording: a
  recording schedule of QVR Pro goes on, and the state then stays on.
- **Online**: whether QVR Pro reaches the camera is shown by the badge of the
  device (local or unreachable) and by the "QVR Pro: camera offline" trigger,
  not by a feature.

## Dashboard

The **QVR Pro camera** widget shows, for the camera chosen in its settings,
the image and its time, the Recording and Online states, a button to start or
stop the manual recording, and a "New image" button. Each button has a
setting to hide it (**Show the recording button**, **Show the new image
button**).

## Scenes

### Triggers

- **QVR Pro: camera offline**: QVR Pro loses a camera, or QVR Pro itself stops
  answering (two camera lists missed in a row, about a minute). Filter on a
  camera, or leave empty for every camera. Variable: the camera name.

### Actions

- **QVR Pro: record for a while**: starts a manual recording of a camera,
  stopped by itself after the chosen time (1 minute to 1 hour). The end is
  kept on the integration's disk: a restart in between still stops it.
- **QVR Pro: refresh the image**: sends a new image of the camera to Gladys
  now, so a "Send a camera image" that follows shows this moment.

To start or stop a recording without a time limit, use "Control a device" on
the Recording feature.

### Scene ideas

- The alarm goes off: **QVR Pro: record for a while** (10 minutes) on every
  outdoor camera, then a message with the image.
- Someone rings: **QVR Pro: refresh the image** on the door camera, then
  "Send a camera image".
- **QVR Pro: camera offline**: a notification, the camera may be unplugged or
  masked.

## Refresh and limits

The camera list (names, online, recording) is read every 30 seconds; a
command is checked again 5 seconds later. Images follow **Image refresh**,
one every 5 seconds per camera at most. Everything stays on your network:
QVR Pro has no quota for local requests, but each login writes a line in the
connection log of the NAS, so the session is kept as long as QVR Pro accepts
it.

## Troubleshooting

- "QVR Pro does not answer": check the address and the port (the one of the
  NAS web interface), and that Gladys reaches the NAS.
- "Something answers, but not like QVR Pro": wrong port, HTTPS ticked on an
  HTTP port (or the other way round), or QVR Pro not installed.
- "refused the user name or the password": correct them and save. If QTS
  blocked the address of Gladys after failed logins, unblock it in Control
  Panel → Security → IP Access Protection.
- "2-step verification": create a user for Gladys without it.
- "The account may not do this": give the user the rights on the cameras in
  QVR Pro, then use **Check the connection**.
- Logs: set the integration log level to debug to see each request (never the
  password nor the session).

## Limits

- No live video and no motion events: the API used here gives images and the
  recording state only.
- The meaning of the camera states was read from recorded answers
  (`NVR_CAM_CONNECT_IDLE`, `NOT_RECORDING`); the other values of QVR Pro are
  not documented and are guessed (a state saying "fail" or "disconnect" is
  offline, any "recording" is recording). Feedback welcome.
- Stopping a recording from Gladys only ends a manual recording.
- Developed and tested without a QNAP NAS (see above).

## Credits

API calls and test answers from
[pyqvrpro](https://github.com/oblogic7/pyqvrpro) (MIT, Matt Snyder), the
library of the Home Assistant `qvr_pro` integration (Apache 2.0).
