# QVR Pro fixtures

Real answers of a QVR Pro server, from the recorded tests of
[pyqvrpro](https://github.com/oblogic7/pyqvrpro) (MIT, Matt Snyder), the library
of the Home Assistant `qvr_pro` integration, anonymized: user name, session id,
`cuid`, camera GUIDs, MAC and IP addresses replaced (documentation ranges and
invented values).

- `login.xml`: `/cgi-bin/authLogin.cgi`, accepted (`authPassed 1`, `authSid`);
- `login-refused.xml`: the same with a wrong password (`authPassed 0`,
  `errorValue -1`);
- `camera-list.json`: `/qvrpro/camera/list`, three cameras
  (`status: NVR_CAM_CONNECT_IDLE`, `rec_state: NOT_RECORDING`);
- `mrec.json`: `PUT /qvrpro/camera/mrec/<guid>/start` and `stop`.

Not recorded anywhere public, so built by hand in `test/helpers/fakeQvr.js`
and marked as such: the `/qvrentry` answer (`is_qvp`), what QVR Pro answers to
an expired session, a camera that is offline or recording.
