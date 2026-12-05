import { artUrl, nextArtHost, onArtError, PODCAST_PLACEHOLDER } from '../../lib/podcasts';

/**
 * A podcast cover from the checker's art route. When it can't be had, the other
 * checker instances are asked, then `fallback` (another cover token, e.g. the
 * newest episode's) is tried, then the microphone placeholder.
 */
export default function PodcastArt({ art, fallback, px = 128, className = '' }) {
  const first = art || fallback;
  return (
    <img
      className={`pod-art ${className}`}
      src={first ? artUrl(first, px) : PODCAST_PLACEHOLDER}
      alt=""
      loading="lazy"
      onError={(e) => {
        const img = e.currentTarget;
        const other = nextArtHost(img);
        if (other) { img.src = other; return; }
        const next = fallback && first !== fallback && !img.dataset.fellBack ? artUrl(fallback, px) : null;
        if (next) { img.dataset.fellBack = '1'; img.src = next; } else onArtError(e);
      }}
    />
  );
}
