/**
 * An upright (9:16) recording from any camera. A reaction to a comment, or to
 * a video that is not a landscape post, becomes a Short, so the take has to be
 * vertical. A phone held upright already gives that; a laptop webcam gives a
 * wide picture, so its middle is cut out onto a canvas and that is recorded,
 * with the camera's own sound.
 */

export const UPRIGHT = 9 / 16;

/** The middle 9:16 slice of a w x h picture, or the whole of it when it is upright already. */
export function cropRect(w, h, ratio = UPRIGHT) {
  const width = Number(w) || 0;
  const height = Number(h) || 0;
  if (!width || !height) return null;
  if (width / height <= ratio + 0.001) return { sx: 0, sy: 0, sw: width, sh: height };
  const sw = Math.max(2, Math.round(height * ratio / 2) * 2); // even: encoders want it
  return { sx: Math.round((width - sw) / 2), sy: 0, sw, sh: height };
}

/**
 * The stream to record: the camera's own when it is upright, otherwise the
 * cropped canvas plus the camera's audio tracks. `stop()` ends the drawing and
 * the canvas track; the camera's tracks are left to their owner.
 */
export function uprightStream(stream, { doc = document, fps = 30 } = {}) {
  const track = stream?.getVideoTracks?.()[0];
  const settings = track?.getSettings?.() || {};
  const first = cropRect(settings.width, settings.height);
  if (!track || !first || (first.sw === settings.width && first.sh === settings.height)) {
    return { stream, cropped: false, stop() {} };
  }

  const video = doc.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.srcObject = new MediaStream([track]);
  video.play?.()?.catch?.(() => {});

  const canvas = doc.createElement('canvas');
  canvas.width = first.sw;
  canvas.height = first.sh;
  const ctx = canvas.getContext('2d');

  let running = true;
  let timer = null;
  const draw = () => {
    if (!running) return;
    if (video.readyState >= 2 && ctx) {
      const r = cropRect(video.videoWidth, video.videoHeight);
      if (r) ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, 0, 0, canvas.width, canvas.height);
    }
    timer = setTimeout(draw, 1000 / fps);
  };
  draw();

  const out = canvas.captureStream(fps);
  stream.getAudioTracks().forEach((a) => out.addTrack(a));

  return {
    stream: out,
    cropped: true,
    stop() {
      running = false;
      clearTimeout(timer);
      out.getVideoTracks().forEach((v) => v.stop());
      video.srcObject = null;
    },
  };
}
