// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
// What they add to "Control a device":
//   - `record_clip`: a manual recording that stops by itself after a while
//     (the alarm goes off, someone rings: record 5 minutes). The end is kept
//     in /data, so a restart in between still stops it;
//   - `refresh_image`: a new image of the camera in Gladys now, so a
//     "Send a camera image" that follows sends the image of this moment, not
//     the one of the last period.
// -----------------------------------------------------------------------------

import { CLIP_MINUTES } from './hub.js';
import { ACTION_TEXT, ActionFailure } from './texts.js';

async function recordClip(hub, { fields }) {
  const camera = hub.require(fields?.camera);
  const minutes = String(fields?.duration ?? '');
  if (!CLIP_MINUTES.includes(minutes)) {
    throw new ActionFailure(ACTION_TEXT.badDuration);
  }
  await hub.setRecording(camera, true, { minutes: Number(minutes) });
}

async function refreshImage(hub, { fields }) {
  await hub.refreshImage(fields?.camera);
}

export const SCENE_ACTIONS = { record_clip: recordClip, refresh_image: refreshImage };
