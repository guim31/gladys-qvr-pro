# Security policy

## Reporting a vulnerability

Please do **not** report a security problem in a public issue, pull request or
forum post.

Report it privately through GitHub instead: open the **Security** tab of this
repository, then **Report a vulnerability**.

No such button? Private reporting is not enabled yet: open an issue that only
asks the maintainers for a private contact, without any detail of the problem,
and send the report there.

Include, when you can:

- the version of the integration and of Gladys;
- what an attacker can do, and the steps to reproduce it;
- the log lines that help (remove tokens, passwords and addresses first).

The fix ships as a new version of the integration, and the advisory is
published once users can update.

## Supported versions

Only the latest release receives security fixes: update the integration from
Gladys before reporting a problem.

## Scope

In scope: the code of this repository and the Docker image it publishes.

What the integration keeps and sends:

- The QVR Pro user name and password stay in the Gladys configuration; the
  container never writes them to disk nor to its logs. The password goes to
  the NAS in base64 (the QTS login), so use HTTPS on an untrusted network.
- With HTTPS, the certificate of the NAS is **not verified** (QNAP serves a
  self-signed one by default): the integration is meant for your local
  network.
- The QVR Pro session id travels in the request URLs and stays in memory; it
  is never logged.
- `/data/qvr-pro-state.json` holds only the end time of the timed recordings
  started by a scene (camera GUID and a date).
- Network: only the NAS address configured, on its web port. No cloud
  service.

Out of scope: Gladys Assistant itself (see its
[security policy](https://github.com/GladysAssistant/Gladys/security/policy)),
and QVR Pro, QTS and the cameras the integration talks to.
