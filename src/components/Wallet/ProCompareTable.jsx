import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from '../v2/Icon';
import { Segmented } from '../v2/ui';
import { formatNumber } from '../../i18n';
import { proCompareGroups } from './proCompare';
import './ProCompareTable.scss';

/**
 * Free vs Pro (owner 2026-12-20), under the plans in the wallet's Pro panel:
 * in place of the SDK's perk tabs, a table with a row per perk and what each
 * tier gets. The rows and where each one is enforced: ./proCompare.js.
 *
 * The four groups (General, Uploads, Live streaming, Points) are tabs over the
 * table, each counting its perks; General is open first (owner 2026-12-20: tabs,
 * not collapsible headers).
 *
 * `askBot`: the Speaky AI row (the bot is on). `narrate`: the Blog to podcast
 * rows (/narrate is open to this viewer, utils/config.js narrationEnabledFor).
 */
export default function ProCompareTable({ askBot = false, narrate = false }) {
  const { t } = useTranslation();
  const groups = proCompareGroups({ askBot, narrate });
  const [active, setActive] = useState(groups[0].id);
  const group = groups.find((g) => g.id === active) || groups[0];
  const groupName = (g) => t(`wallet.proCompare.groups.${g.id}`);
  const cell = (c) => {
    if (c === true) return <><Icon name="check" size={18} weight={700} className="pro-compare__yes" /><span className="pro-compare__sr">{t('wallet.proCompare.included')}</span></>;
    if (c === false) return <><Icon name="remove" size={18} className="pro-compare__no" /><span className="pro-compare__sr">{t('wallet.proCompare.notIncluded')}</span></>;
    if (typeof c === 'number') return formatNumber(c);
    // 480p, 1080p: the same in every language.
    if (c.v === 'res') return `${c.p}p`;
    const { v, ...params } = c;
    return t(`wallet.proCompare.values.${v}`, params);
  };
  return (
    <section className="pro-compare" aria-labelledby="pro-compare-title">
      <h3 id="pro-compare-title" className="pro-compare__title">{t('wallet.proCompare.title')}</h3>
      <Segmented
        className="pro-compare__tabs"
        scroll
        label={t('wallet.proCompare.title')}
        value={group.id}
        onChange={setActive}
        options={groups.map((g) => ({ value: g.id, icon: g.icon, label: groupName(g), count: formatNumber(g.rows.length) }))}
      />
      <div role="tabpanel" aria-label={groupName(group)}>
        <table className="pro-compare__table">
          <thead>
            <tr>
              <th scope="col"><span className="pro-compare__sr">{t('wallet.proCompare.feature')}</span></th>
              <th scope="col" className="pro-compare__tier">{t('wallet.proCompare.free')}</th>
              <th scope="col" className="pro-compare__tier is-pro">
                <Icon name="rocket_launch" size={14} fill className="pro-compare__pro-icon" />
                {t('wallet.proCompare.pro')}
              </th>
            </tr>
          </thead>
          <tbody>
            {group.rows.map((r) => (
              <tr key={r.id} className="pro-compare__row">
                <th scope="row">{t(`wallet.proCompare.rows.${r.id}`)}</th>
                <td>{cell(r.free)}</td>
                <td className="is-pro">{cell(r.pro)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="pro-compare__foot">{t('wallet.proCompare.footnote')}</p>
    </section>
  );
}
