import { useTranslation } from 'react-i18next';
import { Icon, Progress } from '../v2/ui';
import { cx } from '../v2/helpers';
import { formatNumber } from '../../i18n';
import { usePointsQuestsStatus } from './channelPoints';
import { questTitle } from './pointsEarn';
import './PointsCard.scss';

const SKELETON_ROWS = 3;

/**
 * The signed-in account's weekly quests in the wallet (hangouts GET
 * /points/quests?user=): a progress bar each, a check and the points once done.
 * The live server names each quest's title as an i18n key (`title_key`); a key
 * the app does not have reads as a generic "Weekly quest". Nothing shows
 * without quests (an older server, a failure, an empty week). While they load
 * (or while the wallet still reads the points, `pending`) a skeleton of the same
 * size holds the place, so the helper score beside it never takes the whole
 * row for a moment.
 */
export default function PointsQuests({ user, pending = false }) {
  const { t, i18n } = useTranslation();
  const { data, loading } = usePointsQuestsStatus(user);
  if (user && (pending || loading)) return <QuestsSkeleton t={t} />;
  if (!data || !data.quests.length) return null;

  return (
    <div className="wallet-v2__card points-quests">
      <div className="wallet-v2__card-head">
        <b>{t('wallet.points.questsPanel.title')}</b>
      </div>
      <div className="wallet-v2__card-sub">{t('wallet.points.questsPanel.sub')}</div>
      <ul className="points-quests__list">
        {data.quests.map((q) => {
          const title = questTitle(t, i18n, q);
          const shown = Math.min(q.progress, q.target);
          return (
            <li key={q.id} className={cx('points-quests__row', q.done && 'is-done')}>
              <div className="points-quests__line">
                {q.done && <Icon name="check_circle" size={18} fill className="points-quests__check" />}
                <span className="points-quests__title">{title}</span>
                {q.points > 0 && <span className="points-quests__pts num">+{formatNumber(q.points)}</span>}
              </div>
              <Progress value={q.done ? 100 : (shown / q.target) * 100} tone="cyan" thin label={title} />
              <span className="points-quests__count num">
                {q.done
                  ? t('wallet.points.questsPanel.done')
                  : t('wallet.points.questsPanel.progress', { n: formatNumber(shown), target: formatNumber(q.target) })}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// The card's own head and sub, and rows of the same height as quests: a grey
// line for the title, the empty bar, a short line for the count.
function QuestsSkeleton({ t }) {
  return (
    <div className="wallet-v2__card points-quests is-loading" aria-busy="true">
      <div className="wallet-v2__card-head">
        <b>{t('wallet.points.questsPanel.title')}</b>
      </div>
      <div className="wallet-v2__card-sub">{t('wallet.points.questsPanel.sub')}</div>
      <ul className="points-quests__list" aria-hidden="true">
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <li key={i} className="points-quests__row">
            <div className="points-quests__line">
              <span className="points-quests__title"><span className="v2-skeleton is-line points-quests__skel" /></span>
            </div>
            <Progress value={0} tone="cyan" thin />
            <span className="points-quests__count"><span className="v2-skeleton is-line points-quests__skel is-count" /></span>
          </li>
        ))}
      </ul>
    </div>
  );
}
