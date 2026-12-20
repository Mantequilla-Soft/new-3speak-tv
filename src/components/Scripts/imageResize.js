/**
 * A picture for a storyboard frame, made small enough to upload: at most
 * `max` px on its long side, as JPEG. Smaller pictures, and anything the
 * browser cannot draw (a GIF stays a GIF), go as they are.
 */
export async function resizeImage(file, { max = 1280, quality = 0.85 } = {}) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type || '')) return file;
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return file;
  }
  const { width, height } = bitmap;
  const scale = Math.min(1, max / Math.max(width, height));
  if (scale === 1 && file.type === 'image/jpeg' && file.size < 600 * 1024) {
    bitmap.close?.();
    return file;
  }
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) return file;
  const name = String(file.name || 'frame').replace(/\.[a-z0-9]+$/i, '') || 'frame';
  try {
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
  } catch {
    return blob;
  }
}

/** The first image in a paste or drop, or null. */
export function imageFromTransfer(dt) {
  if (!dt) return null;
  for (const f of Array.from(dt.files || [])) if (/^image\//.test(f.type)) return f;
  for (const it of Array.from(dt.items || [])) {
    if (it.kind === 'file' && /^image\//.test(it.type)) return it.getAsFile();
  }
  return null;
}
