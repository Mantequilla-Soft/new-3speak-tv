import { Link } from 'react-router-dom';
import PropTypes from 'prop-types';
import { Icon } from '../v2/Icon';
import { ideasOfPlaylist } from '../../lib/playlistIdeas';
import './PlaylistCard.scss';
import { useTranslation } from 'react-i18next';

function WatchLaterPlaylistCard({ playlist }) {
  const { t } = useTranslation();
  // Saved ideas count too (lib/playlistIdeas.js).
  const count = (playlist?.items?.length || 0) + ideasOfPlaylist(playlist).length;

  return (
    <div className="watch-later-playlist-card-container">
      <Link to={`/playlist/${playlist.id}`} className="watch-later-playlist-card plc">
        <div className="plc-stack">
          <div className="img-wrap plc-art plc-art--accent">
            <Icon name="schedule" size={32} />
            <span className="plc-count">{count}</span>
            <span className="plc-privacy" title={t('playlists.private')}><Icon name="lock" size={14} /></span>
          </div>
        </div>
        <h2 className="plc-title">{t('cards.watchLater.title')}</h2>
        <div className="plc-sub" title={t('cards.watchLater.subtitle')}>{t('common.units.videos', { count })} · {t('cards.playlist.private')}</div>
      </Link>
    </div>
  );
}

WatchLaterPlaylistCard.propTypes = {
  playlist: PropTypes.object.isRequired,
  username: PropTypes.string.isRequired,
};

export default WatchLaterPlaylistCard;
