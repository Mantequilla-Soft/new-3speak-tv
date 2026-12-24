import { useCallback, useEffect, useRef, useState } from 'react';
import VideoControls from './VideoControls';

/**
 * Our controls for a small player that otherwise uses the browser's own (`<video
 * controls>`): those are part of the picture, so on a video its creator turned
 * (hooks/usePictureTurn.js) they would lie on their side with it.
 *
 * Takes what usePlayer() returns, and goes over the <video> inside its box.
 */
export default function TurnedControls({ playerState, togglePlay, seek, setMuted, setVolume }) {
  const rootRef = useRef(null);
  const [visible, setVisible] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const timer = useRef(null);

  const wake = useCallback(() => {
    setVisible(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setVisible(false), 3000);
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    const onChange = () => setFullscreen(!!rootRef.current && document.fullscreenElement === rootRef.current.parentElement);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const { currentTime, duration, buffered, paused, muted, volume } = playerState;
  return (
    <div ref={rootRef} className="vc-turned" onMouseMove={wake}>
      <div className="vc-turned__tap" onClick={() => { togglePlay(); wake(); }} />
      <VideoControls
        currentTime={currentTime}
        duration={duration}
        buffered={buffered}
        isPlaying={!paused}
        isMuted={muted}
        volume={volume}
        isFullscreen={fullscreen}
        isVisible={visible || paused}
        onTogglePlay={togglePlay}
        onToggleMute={() => setMuted(!muted)}
        onVolumeChange={(v) => { setVolume(v); setMuted(v === 0); }}
        onSeekBackward={() => seek(Math.max(0, currentTime - 10))}
        onSeekForward={() => seek(Math.min(duration, currentTime + 10))}
        onSeek={seek}
        onToggleFullscreen={() => {
          if (document.fullscreenElement) document.exitFullscreen?.();
          else rootRef.current?.parentElement?.requestFullscreen?.();
        }}
        onHoldControls={() => { clearTimeout(timer.current); setVisible(true); }}
        onReleaseControls={wake}
      />
    </div>
  );
}
