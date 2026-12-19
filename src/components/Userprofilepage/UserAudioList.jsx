import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useProfileAudioPlaylists } from '../../lib/profileLayout';
import AudioTile, { AudioTileSkeleton } from '../AudioTile/AudioTile';
import { audioItemPath } from '../AudioItem/AudioItemView';
import AudioPlaylistTile from '../AudioPlaylistTile/AudioPlaylistTile';
import ProfileEmptyState from './ProfileEmptyState';
import { Segmented } from '../v2/ui';
import { sortAudioList } from '../../lib/channelSort';
import { useUserAudio } from '../../hooks/useUserAudio';
import './UserAudioList.scss';

// A podcast here = a public playlist of this creator's that holds nothing but
// audio. The checker's /audio/playlists returns every playlist with at least
// one track; `totalItems` counts its videos too, so equal counts mean audio-only.
const isAudioOnly = (p) => p.trackCount > 0 && p.trackCount === p.totalItems;

// `limit` renders only the newest N (the Overview tab shows a preview row, and
// has its own albums section, so podcasts only show on the full Audio tab).
// `sort`: the Content tab's order (lib/channelSort.js); all of it is loaded,
// so it is sorted here.
function UserAudioList({ user, limit = 0, isOwnProfile = false, sort = 'newest' }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: loaded = [], isLoading } = useUserAudio(user);
  const audio = useMemo(() => (sort === 'newest' ? loaded : sortAudioList(loaded, sort)), [loaded, sort]);
  const { data: playlists = [] } = useProfileAudioPlaylists(limit > 0 ? null : user);
  const podcasts = limit > 0 ? [] : playlists.filter(isAudioOnly);

  // Loading: empty tiles in the same grid the tracks will fill.
  if (isLoading) {
    return (
      <div className="audio-tile-grid user-audio-list-grid" aria-busy="true" aria-label={t('common.status.loading')}>
        <AudioTileSkeleton count={limit > 0 ? Math.min(limit, 6) : 10} />
      </div>
    );
  }
  if (audio.length === 0 && podcasts.length === 0) {
    return <ProfileEmptyState kind="audio" isOwnProfile={isOwnProfile} username={user} />;
  }

  const shown = limit > 0 ? audio.slice(0, limit) : audio;
  const grid = audio.length > 0 && (
    <div className="audio-tile-grid user-audio-list-grid">
      {shown.map((item) => (
        <AudioTile
          key={item._id || item.permlink}
          item={item}
          contextItems={audio}
          onOpen={() => navigate(audioItemPath(item))}
        />
      ))}
    </div>
  );

  if (podcasts.length === 0) return grid;

  // On a phone the two sections become sub-tabs (Playlists / Audio) instead of
  // one long stack; desktop keeps both headed sections. The sub-tab lives in the
  // URL (`?tab=audio&sub=audio`) so back-navigation from a tile lands on it.
  const sub = grid && searchParams.get('sub') === 'audio' ? 'audio' : 'playlists';
  const selectSub = (next) => {
    const params = new URLSearchParams(searchParams);
    params.set('sub', next);
    setSearchParams(params, { replace: true });
  };
  return (
    <>
      {grid && (
        <div className="user-audio-subtabs">
          <Segmented
            options={[
              { value: 'playlists', label: t('profile.tabs.playlists'), count: podcasts.length },
              { value: 'audio', label: t('profile.tabs.audio'), count: audio.length },
            ]}
            value={sub}
            onChange={selectSub}
            label={t('profile.tabs.audio')}
          />
        </div>
      )}
      <section className={`user-audio-section${grid && sub !== 'playlists' ? ' is-sub-hidden' : ''}`}>
        <h3 className="user-audio-heading">{t('audio.page.sections.podcasts')}</h3>
        <div className="audio-tile-grid user-audio-list-grid">
          {podcasts.map((p) => <AudioPlaylistTile key={p.id} playlist={p} />)}
        </div>
      </section>
      {grid && (
        <section className={`user-audio-section${sub !== 'audio' ? ' is-sub-hidden' : ''}`}>
          <h3 className="user-audio-heading">{t('profile.audioTab.files')}</h3>
          {grid}
        </section>
      )}
    </>
  );
}

export default UserAudioList;
