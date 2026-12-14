// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `camera`.
//
// The Gladys camera box shows the image only. This widget adds what QVR Pro
// knows: whether it records the camera and reaches it, and buttons to start
// or stop the manual recording and to bring a new image. Each group of
// buttons has a setting to hide it.
//
// Budget (8 components, 2 texts): a caption, the image, one status list, two
// buttons.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { namesFor } from './devices.js';
import { WIDGET_KEY, imageTag } from './hub.js';
import { ACTION_TEXT, ActionFailure, CONNECTION_TEXT, pick } from './texts.js';

// Numbered: the core drops a button whose action key is already taken.
export const ACTIONS = {
  START: 'record_1',
  STOP: 'stop_1',
  REFRESH: 'refresh_1',
};
// How long `get` waits for a first image before showing the caption alone.
const FIRST_IMAGE_WAIT_MS = 8000;

export const TEXT = {
  pick: {
    en: 'Choose a camera in the settings of this widget.',
    fr: 'Choisissez une caméra dans les réglages de ce widget.',
    de: 'Wähle in den Einstellungen dieses Widgets eine Kamera aus.',
    es: 'Elija una cámara en la configuración de este widget.',
  },
  unknown: {
    en: 'This camera is no longer imported from QVR Pro, or QVR Pro does not answer.',
    fr: "Cette caméra n'est plus importée de QVR Pro, ou QVR Pro ne répond pas.",
    de: 'Diese Kamera wird nicht mehr aus QVR Pro importiert, oder QVR Pro antwortet nicht.',
    es: 'Esta cámara ya no se importa de QVR Pro, o QVR Pro no responde.',
  },
  imageAt: { en: 'Image', fr: 'Image', de: 'Bild', es: 'Imagen' },
  noImage: {
    en: 'No image yet',
    fr: 'Pas encore d’image',
    de: 'Noch kein Bild',
    es: 'Aún no hay imagen',
  },
  offline: { en: 'offline', fr: 'hors ligne', de: 'offline', es: 'sin conexión' },
  yes: { en: 'Yes', fr: 'Oui', de: 'Ja', es: 'Sí' },
  no: { en: 'No', fr: 'Non', de: 'Nein', es: 'No' },
  start: { en: 'Record', fr: 'Enregistrer', de: 'Aufnehmen', es: 'Grabar' },
  stop: { en: 'Stop recording', fr: 'Arrêter', de: 'Aufnahme stoppen', es: 'Detener' },
  refresh: { en: 'New image', fr: 'Nouvelle image', de: 'Neues Bild', es: 'Nueva imagen' },
};

const t = (text, language) => pick(text, language);

export const imageKey = (camera) => `cam-${imageTag(camera)}-${camera.imageSeq.toString(36)}`;

function message(text, language) {
  return {
    ttl_seconds: 60,
    components: [{ type: 'text', variant: 'body', text: t(text, language) }],
  };
}

function timeOf(at, language) {
  return new Intl.DateTimeFormat(language, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(new Date(at));
}

const button = (label, icon, key) => ({
  type: 'button',
  label,
  icon,
  style: 'secondary',
  action: { key },
});

// A boolean setting, on unless switched off (older widgets have none).
const shown = (settings, key) => settings?.[key] !== false && settings?.[key] !== 'false';

async function get(hub, { settings, language = 'en' }) {
  if (!hub.client) {
    return message(CONNECTION_TEXT.noConfig, language);
  }
  const camera = settings?.camera ? hub.resolveDevice(settings.camera) : null;
  if (!camera?.listed) {
    return message(settings?.camera ? TEXT.unknown : TEXT.pick, language);
  }
  if (!camera.image && camera.online && hub.server === 'ok') {
    // The first look at this camera: wait a little for an image.
    await Promise.race([
      hub.grab(camera).catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, FIRST_IMAGE_WAIT_MS).unref?.()),
    ]);
  }
  const names = namesFor(language);
  const caption = [
    camera.image
      ? `${t(TEXT.imageAt, language)} ${timeOf(camera.image.at, language)}`
      : t(TEXT.noImage, language),
  ];
  if (camera.online === false) {
    caption.push(t(TEXT.offline, language));
  }
  const components = [{ type: 'text', variant: 'caption', text: caption.join(' · ') }];
  if (camera.image) {
    components.push({
      type: 'image',
      key: imageKey(camera),
      alt: hub.displayName(camera),
      fit: 'contain',
    });
  }
  components.push({
    type: 'status',
    items: [
      {
        label: names.recording,
        icon: 'video',
        value: camera.recording === null ? '-' : t(camera.recording ? TEXT.yes : TEXT.no, language),
        color: camera.recording ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
      },
      {
        label: names.online,
        icon: 'wifi',
        value: camera.online === null ? '-' : t(camera.online ? TEXT.yes : TEXT.no, language),
        color: camera.online === false ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS,
      },
    ],
  });
  if (shown(settings, 'show_recording_buttons') && camera.online !== false) {
    components.push(
      camera.recording
        ? button(t(TEXT.stop, language), 'square', ACTIONS.STOP)
        : button(t(TEXT.start, language), 'circle', ACTIONS.START),
    );
  }
  if (shown(settings, 'show_refresh_button') && camera.online !== false) {
    components.push(button(t(TEXT.refresh, language), 'refresh-cw', ACTIONS.REFRESH));
  }
  const every = hub.config?.snapshotSeconds || 60;
  return {
    ttl_seconds: Math.min(Math.max(every, 10), 300),
    components,
  };
}

async function action(hub, { actionKey, settings }) {
  const camera = hub.require(settings?.camera);
  switch (actionKey) {
    case ACTIONS.REFRESH:
      return { message: await hub.refreshImage(settings.camera) };
    case ACTIONS.START:
    case ACTIONS.STOP:
      return { message: await hub.setRecording(camera, actionKey === ACTIONS.START) };
    default:
      throw new ActionFailure(ACTION_TEXT.badCommand);
  }
}

export const WIDGETS = {
  [WIDGET_KEY]: { get, action },
};
