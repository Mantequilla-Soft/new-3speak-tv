import * as tus from 'tus-js-client';
import { createElement, Fragment } from 'react';
import { toastIn } from './toast';
import { t } from '../i18n';
import { EMBED_API_KEY, CHECKER_URL, CHECKER_API_KEY } from './config';
import { pickEmbedEndpoint } from './embedEndpoints';
import { withVideoOwnerProof, uploadProofMetadata } from './videoOwnerProof';
import UploadServerNote from '../components/UploadServerNote/UploadServerNote';

// Every toast from this module is headed "Live"; the message becomes the
// line under it. See utils/toast.js.
const toast = toastIn('Live');

/**
 * Publish a finished OpenPods broadcast as the session's video-on-demand.
 *
 * The whole trick is the permlink: the embed service resolves it as
 *   tokenClaims?.permlink || metadata?.permlink || generateVideoId()
 * so an X-API-Key upload that passes `permlink` in its TUS metadata gets a
 * video row at exactly `{ owner: host, permlink: roomName }` — the same
 * identity as the live stream and the announcement post. The player already
 * tries the VIDEO lookup before the stream lookup, so every existing
 * `?v=host/roomName` link flips from "live" to the VOD by itself. Nothing in
 * the uploader or encoder changes.
 *
 * We deliberately set the permlink UP FRONT rather than renaming afterwards:
 * the encoder's webhook updates the row with `updateOne({ permlink })`, so a
 * post-upload rename would orphan the encode and the video would never reach
 * `status: 'published'`.
 *
 * Runs at module scope (not inside a component) so it keeps going after the
 * studio modal unmounts.
 */
export async function publishStreamVod({
  blob,
  filename,
  duration,
  roomName,
  owner,
  title,
  description,
  tags,
  thumbnailUrl,
}) {
  if (!blob || !roomName || !owner) return;

  if (!EMBED_API_KEY) {
    console.error('[streamVod] No embed API key configured — cannot publish the stream VOD.');
    toast.error(t('misc.streamVod.uploadKeyMissing'));
    return;
  }

  const toastId = toast.loading(t('misc.streamVod.uploading', { pct: 0 }));

  try {
    const { base, uploadUrl } = await pickEmbedEndpoint();
    // The percentage, with the server that took the file in small under it
    // (components/UploadServerNote: host only).
    const uploadingLine = (pct) => createElement(
      Fragment, null,
      t('misc.streamVod.uploading', { pct }),
      createElement(UploadServerNote, { url: base || uploadUrl }),
    );
    toast.loading(uploadingLine(0), { id: toastId });

    const proofMeta = await uploadProofMetadata(owner, { establish: true });
    await new Promise((resolve, reject) => {
      const upload = new tus.Upload(blob, {
        endpoint: uploadUrl,
        chunkSize: 8 * 1024 * 1024,
        retryDelays: [0, 3000, 5000, 10000, 20000, 30000],
        removeFingerprintOnSuccess: true,
        headers: { 'X-API-Key': EMBED_API_KEY },
        metadata: {
          filename: filename || `${roomName}.webm`,
          filetype: blob.type || 'video/webm',
          frontend_app: '3speak-tv',
          owner,
          ...proofMeta,
          short: 'false',
          duration: String(Math.round(duration || 0)),
          // The stream id IS the asset permlink — see the note above.
          permlink: roomName,
        },
        onProgress: (sent, total) => {
          const pct = total ? Math.round((sent / total) * 100) : 0;
          toast.loading(uploadingLine(pct), { id: toastId });
        },
        onError: reject,
        onSuccess: resolve,
      });
      upload.start();
    });

    // Give the row a real title + link it to the announcement post. The Hive
    // post for this session lives at the SAME owner/permlink, so this is the
    // correct association, and it's what makes the title show up (the checker
    // reads hive_title || embed_title || originalFilename).
    const apiBase = (base || '').replace(/\/+$/, '');
    await fetch(`${apiBase}/video/${encodeURIComponent(roomName)}/hive`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-API-Key': EMBED_API_KEY },
      body: JSON.stringify(await withVideoOwnerProof({
        hive_author: owner,
        hive_permlink: roomName,
        hive_title: title || `Live stream — ${roomName}`,
        hive_body: description || '',
        hive_tags: Array.isArray(tags) ? tags : [],
      }, 'hive', owner, roomName)),
    }).catch((err) => console.warn('[streamVod] hive association failed (non-fatal):', err));

    // Stamp it as an OpenPods recording so the profile's Streams tab can find
    // it without inferring from the filename.
    if (CHECKER_API_KEY) {
      await fetch(`${CHECKER_URL}/video/openpod`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${CHECKER_API_KEY}` },
        body: JSON.stringify(await withVideoOwnerProof({ owner, permlink: roomName, room: roomName }, 'openpod', owner, roomName)),
      }).catch((err) => console.warn('[streamVod] openpod flag failed (non-fatal):', err));
    }

    if (thumbnailUrl) {
      await fetch(`${apiBase}/video/${encodeURIComponent(roomName)}/thumbnail`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': EMBED_API_KEY },
        body: JSON.stringify(await withVideoOwnerProof({ thumbnail_url: thumbnailUrl }, 'thumbnail', owner, roomName)),
      }).catch((err) => console.warn('[streamVod] thumbnail failed (non-fatal):', err));
    }

    toast.success(t('misc.streamVod.uploaded'), {
      id: toastId,
      duration: 8000,
    });
  } catch (err) {
    console.error('[streamVod] upload failed:', err);
    toast.error(t('misc.streamVod.uploadFailed'), { id: toastId });
  }
}
