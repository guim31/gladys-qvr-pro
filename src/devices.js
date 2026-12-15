// -----------------------------------------------------------------------------
// What QVR Pro becomes in Gladys: one camera device per QVR Pro camera
// (channel), keyed by its QVR Pro GUID, with
//   - its image (`camera/image`), pushed by the integration;
//   - `recording` (`switch/binary`): whether QVR Pro records the camera now,
//     and the manual recording of QVR Pro when the user switches it. Switching
//     it off ends a manual recording only: a recording schedule of QVR Pro
//     goes on (and the state stays on).
// Whether QVR Pro reaches the camera is the device's transport badge
// (`local` / `unreachable`) and the "Camera offline" trigger, not a feature:
// the core's `camera/enabled` is the user's private mode (at 0 it blocks the
// images), not an online state.
//
// Feature keys are forever: they are part of the external ids.
// -----------------------------------------------------------------------------

export const DEVICE_TYPE = 'camera';

export const FEATURE_KEYS = {
  IMAGE: 'image',
  RECORDING: 'recording',
};

// Feature names, frozen when the user adds the device (`online`: the widget only).
export const NAMES = {
  en: { image: 'Image', recording: 'Recording', online: 'Online' },
  fr: { image: 'Image', recording: 'Enregistrement', online: 'En ligne' },
  de: { image: 'Bild', recording: 'Aufnahme', online: 'Online' },
  es: { image: 'Imagen', recording: 'Grabación', online: 'En línea' },
};

export const namesFor = (language) => NAMES[language] ?? NAMES.en;

/** The ids of one camera: its QVR Pro GUID, unique on the server. */
export function deviceIds(gladys, guid) {
  return gladys.externalIds(DEVICE_TYPE, String(guid));
}

/** The feature key behind a feature external id (`…:recording`). */
export function featureKeyOf(externalId) {
  return (
    String(externalId ?? '')
      .split(':')
      .pop() || null
  );
}

/** The camera name in QVR Pro, or its channel. */
export function deviceName(camera) {
  const name = String(camera.name ?? '').trim();
  return (name || (camera.channel ? `QVR Pro ${camera.channel}` : 'QVR Pro')).slice(0, 80);
}

export function featureSpecs(language) {
  const names = namesFor(language);
  return [
    {
      key: FEATURE_KEYS.IMAGE,
      category: 'camera',
      type: 'image',
      name: names.image,
      min: 0,
      max: 0,
      read_only: true,
      has_feedback: false,
      keep_history: false,
    },
    {
      key: FEATURE_KEYS.RECORDING,
      category: 'switch',
      type: 'binary',
      name: names.recording,
      min: 0,
      max: 1,
      read_only: false,
      has_feedback: true,
      keep_history: true,
    },
  ];
}

export function buildDevice(gladys, camera, language) {
  const ids = deviceIds(gladys, camera.guid);
  const model = [camera.brand, camera.model].filter(Boolean).join(' ');
  return {
    name: deviceName(camera),
    external_id: ids.device,
    model: model ? `${model} (QVR Pro)`.slice(0, 80) : 'QVR Pro',
    // The camera list is read by the container on its own timer
    // (Gladys#3198): the Gladys scheduler has no use here.
    should_poll: false,
    params: [{ name: 'QVR_CAMERA_GUID', value: camera.guid }],
    features: featureSpecs(language).map(({ key, ...spec }) => ({
      ...spec,
      external_id: ids.feature(key),
    })),
  };
}
