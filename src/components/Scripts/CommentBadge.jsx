import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/ui';

/** The comment button on a block, shot or frame: the open count, or a quiet "comment". */
export default function CommentBadge({ n = 0, canComment, onClick }) {
  const { t } = useTranslation();
  if (!n && !canComment) return null;
  const label = n ? t('scripts.comments.openN', { n }) : t('scripts.comments.add');
  return (
    <button type="button" className={`scripts-cbadge${n ? ' has-n' : ''}`} onClick={onClick} aria-label={label} title={label}>
      <Icon name={n ? 'forum' : 'chat_bubble'} size={16} />
      {n > 0 && <span className="num">{n}</span>}
    </button>
  );
}
