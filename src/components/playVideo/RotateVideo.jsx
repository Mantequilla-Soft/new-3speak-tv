import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '../v2/ui';
import { createLowResPreviewPlayer } from '../../lib/lowResPreviewPlayer';
import { createPictureTurn } from '../../lib/pictureTurn';

/**
 * "Rotate video" in the edit window: the video itself, muted and small, turned the way
 * the creator picks. `value` is degrees clockwise; the file is not touched, the players
 * turn the picture (hooks/usePictureTurn.js).
 */
export default function RotateVideo({ author, permlink, value, onChange, disabled }) {
  const { t } = useTranslation();
  const videoRef = useRef(null);
  const turnRef = useRef(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return undefined;
    const turn = createPictureTurn(el);
    turnRef.current = turn;
    const player = createLowResPreviewPlayer(el, { loop: true });
    player.load(`${author}/${permlink}`)
      .then(() => { if (!player.destroyed) player.play().catch(() => {}); })
      .catch(() => { /* no picture to show: the buttons still work */ });
    return () => {
      turnRef.current = null;
      turn.destroy();
      try { player.destroy(); } catch { /* already gone */ }
    };
  }, [author, permlink]);

  useEffect(() => { turnRef.current?.set(value); }, [value, author, permlink]);

  const by = (degrees) => onChange((value + degrees) % 360);
  return (
    <div className="evm-sec__grid">
      <div className="evm-preview evm-rotate v2-thumb r16">
        <video ref={videoRef} muted playsInline disablePictureInPicture aria-hidden="true" tabIndex={-1} />
      </div>
      <div className="evm-sec__side">
        <p className="evm-copy">{t('watch.edit.rotateHint')}</p>
        <div className="evm-row">
          <Button variant="secondary" icon="rotate_left" onClick={() => by(270)} disabled={disabled}>
            {t('watch.edit.rotateLeft')}
          </Button>
          <Button variant="secondary" icon="rotate_right" onClick={() => by(90)} disabled={disabled}>
            {t('watch.edit.rotateRight')}
          </Button>
        </div>
      </div>
    </div>
  );
}
