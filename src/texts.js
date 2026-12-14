// -----------------------------------------------------------------------------
// Every text the integration sends to Gladys outside the widget
// (src/widgets.js) and the feature names (src/devices.js): connection status,
// action messages and errors, the "Check the connection" report. Four
// languages, the four of the Gladys interface; German says "du", Spanish
// "usted". test/i18n.test.js checks every table.
// -----------------------------------------------------------------------------

import { LANGUAGES } from './config.js';
import { ERROR_KINDS } from './qvr/client.js';

export const pick = (text, language) => text[language] ?? text.en;

/** A multi-language object built by a function of the language. */
export const localized = (render) =>
  Object.fromEntries(LANGUAGES.map((language) => [language, render(language)]));

/**
 * A failed action: Gladys shows in red what a handler throws, in green what it
 * returns. The message is the multi-language object, so the user reads it in
 * the language of the interface.
 */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

export const INIT_FAILED = {
  en: 'The integration could not start: see its logs.',
  fr: "L'intégration n'a pas pu démarrer : voir ses logs.",
  de: 'Die Integration konnte nicht starten: Sieh dir ihre Protokolle an.',
  es: 'La integración no pudo iniciarse: consulte sus registros.',
};

// What went wrong with QVR Pro, one text per error kind of the client.
export const ERROR_TEXT = {
  [ERROR_KINDS.NETWORK]: {
    en: 'QVR Pro does not answer at this address and port.',
    fr: 'QVR Pro ne répond pas à cette adresse et ce port.',
    de: 'QVR Pro antwortet unter dieser Adresse und diesem Port nicht.',
    es: 'QVR Pro no responde en esta dirección y puerto.',
  },
  [ERROR_KINDS.AUTH]: {
    en: 'QVR Pro refused the user name or the password. Correct them, then save: no new try before.',
    fr: "QVR Pro a refusé l'utilisateur ou le mot de passe. Corrigez-les puis enregistrez : pas de nouvel essai avant.",
    de: 'QVR Pro hat Benutzer oder Passwort abgelehnt. Korrigiere sie und speichere: vorher kein neuer Versuch.',
    es: 'QVR Pro rechazó el usuario o la contraseña. Corríjalos y guarde: no habrá otro intento antes.',
  },
  [ERROR_KINDS.TWO_STEP]: {
    en: 'This account uses 2-step verification: create a QVR Pro user without it for Gladys.',
    fr: 'Ce compte utilise la vérification en deux étapes : créez pour Gladys un utilisateur QVR Pro sans elle.',
    de: 'Dieses Konto nutzt die Zwei-Schritt-Verifizierung: Lege für Gladys einen QVR-Pro-Benutzer ohne sie an.',
    es: 'Esta cuenta usa la verificación en dos pasos: cree para Gladys un usuario de QVR Pro sin ella.',
  },
  [ERROR_KINDS.PERMISSION]: {
    en: 'The account may not do this in QVR Pro: give it the rights on the cameras (live view, recording).',
    fr: "Le compte n'a pas ce droit dans QVR Pro : donnez-lui les droits sur les caméras (direct, enregistrement).",
    de: 'Das Konto darf das in QVR Pro nicht: Gib ihm die Rechte auf die Kameras (Live, Aufnahme).',
    es: 'La cuenta no tiene este permiso en QVR Pro: dele los derechos sobre las cámaras (directo, grabación).',
  },
  [ERROR_KINDS.PROTOCOL]: {
    en: 'Something answers, but not like QVR Pro: check the address, the port and HTTPS.',
    fr: "Quelque chose répond, mais pas comme QVR Pro : vérifiez l'adresse, le port et HTTPS.",
    de: 'Etwas antwortet, aber nicht wie QVR Pro: Prüfe Adresse, Port und HTTPS.',
    es: 'Algo responde, pero no como QVR Pro: compruebe la dirección, el puerto y HTTPS.',
  },
  [ERROR_KINDS.NOT_FOUND]: {
    en: 'QVR Pro does not know this camera any more.',
    fr: 'QVR Pro ne connaît plus cette caméra.',
    de: 'QVR Pro kennt diese Kamera nicht mehr.',
    es: 'QVR Pro ya no conoce esta cámara.',
  },
};

// Shown by Gladys under the integration name when it is not connected.
export const CONNECTION_TEXT = {
  noConfig: {
    en: 'Enter the address of QVR Pro, a user name and its password in the configuration.',
    fr: "Saisissez l'adresse de QVR Pro, un utilisateur et son mot de passe dans la configuration.",
    de: 'Gib die Adresse von QVR Pro, einen Benutzer und sein Passwort in der Konfiguration ein.',
    es: 'Introduzca la dirección de QVR Pro, un usuario y su contraseña en la configuración.',
  },
  ...ERROR_TEXT,
};

// The messages of the actions (manifest action, scene actions, widget).
export const ACTION_TEXT = {
  pickCamera: {
    en: 'Choose a camera.',
    fr: 'Choisissez une caméra.',
    de: 'Wähle eine Kamera.',
    es: 'Elija una cámara.',
  },
  unknownCamera: {
    en: 'This camera is not one of QVR Pro, or QVR Pro does not answer.',
    fr: "Cette caméra n'est pas une caméra de QVR Pro, ou QVR Pro ne répond pas.",
    de: 'Diese Kamera gehört nicht zu QVR Pro, oder QVR Pro antwortet nicht.',
    es: 'Esta cámara no es de QVR Pro, o QVR Pro no responde.',
  },
  badCommand: {
    en: 'Unknown command: start or stop.',
    fr: 'Commande inconnue : démarrer ou arrêter.',
    de: 'Unbekannter Befehl: starten oder stoppen.',
    es: 'Orden desconocida: iniciar o detener.',
  },
  badDuration: {
    en: 'Unknown duration.',
    fr: 'Durée inconnue.',
    de: 'Unbekannte Dauer.',
    es: 'Duración desconocida.',
  },
  started: {
    en: 'Manual recording started.',
    fr: 'Enregistrement manuel démarré.',
    de: 'Manuelle Aufnahme gestartet.',
    es: 'Grabación manual iniciada.',
  },
  stopped: {
    en: 'Manual recording stopped.',
    fr: 'Enregistrement manuel arrêté.',
    de: 'Manuelle Aufnahme gestoppt.',
    es: 'Grabación manual detenida.',
  },
  imageSent: {
    en: 'New image sent to Gladys.',
    fr: 'Nouvelle image envoyée à Gladys.',
    de: 'Neues Bild an Gladys gesendet.',
    es: 'Nueva imagen enviada a Gladys.',
  },
  imageFailed: {
    en: 'QVR Pro gave no image of this camera.',
    fr: "QVR Pro n'a donné aucune image de cette caméra.",
    de: 'QVR Pro hat kein Bild dieser Kamera geliefert.',
    es: 'QVR Pro no dio ninguna imagen de esta cámara.',
  },
};

/** The text of a client error, or a generic one. */
export const errorText = (err) => ERROR_TEXT[err?.kind] ?? ERROR_TEXT[ERROR_KINDS.PROTOCOL];

const MAX_LISTED = 8;

// The pieces of the "Check the connection" report, one table per language.
export const REPORT_TEXT = {
  en: {
    connected: (product, url, count) =>
      `${product} answers at ${url}: ${count} camera(s) imported.`,
    online: 'online',
    offline: 'offline',
    recording: 'recording',
    ignored: (list) => `Not understood in "Cameras to import": ${list}.`,
  },
  fr: {
    connected: (product, url, count) =>
      `${product} répond à ${url} : ${count} caméra(s) importée(s).`,
    online: 'en ligne',
    offline: 'hors ligne',
    recording: 'enregistre',
    ignored: (list) => `Non compris dans « Caméras à importer » : ${list}.`,
  },
  de: {
    connected: (product, url, count) =>
      `${product} antwortet unter ${url}: ${count} Kamera(s) importiert.`,
    online: 'online',
    offline: 'offline',
    recording: 'nimmt auf',
    ignored: (list) => `In „Zu importierende Kameras“ nicht verstanden: ${list}.`,
  },
  es: {
    connected: (product, url, count) =>
      `${product} responde en ${url}: ${count} cámara(s) importada(s).`,
    online: 'en línea',
    offline: 'sin conexión',
    recording: 'grabando',
    ignored: (list) => `No entendido en «Cámaras a importar»: ${list}.`,
  },
};

/** The report of "Check the connection", in the four languages. */
export function reportMessage(summary) {
  return localized((language) => {
    const text = REPORT_TEXT[language];
    const lines = [text.connected(summary.product, summary.url, summary.cameras.length)];
    for (const camera of summary.cameras.slice(0, MAX_LISTED)) {
      const flags = [
        camera.online === true ? text.online : camera.online === false ? text.offline : null,
        camera.recording ? text.recording : null,
      ].filter(Boolean);
      lines.push(flags.length > 0 ? `- ${camera.name}: ${flags.join(', ')}` : `- ${camera.name}`);
    }
    if (summary.cameras.length > MAX_LISTED) {
      lines.push('…');
    }
    if (summary.invalidChannels.length > 0) {
      lines.push(text.ignored(summary.invalidChannels.join(', ')));
    }
    return lines.join('\n');
  });
}
