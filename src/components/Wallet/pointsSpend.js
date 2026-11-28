import { formatNumber } from '../../i18n';

/**
 * The points card's "What you can do with your points": every way to spend
 * them, with what it costs, in groups (live streams, your channel, you and
 * others). A row the balance covers gets a button to go and do it; one it
 * does not says how many points are still missing. A way to spend shows only
 * when the live server names its price, so an older server lists only what it
 * sells:
 *   promote   a video at the top of Discover (GET /points/promote/quote, a day)
 *   boost     a points boost in a live stream (points info `boostMin` and up)
 *   predict   a stake on a prediction in a live stream (any amount from 1)
 *   send      points sent to another account, from the wallet (`transfers`:
 *             the awards config's `transfer`, a server that can)
 *   tip       a points tip to a creator from the Tip button of their post
 *   the shop  everything in GET /points/shop `items` that is on (`shop`)
 * Each row says where it happens: `to` (a page), `shop` (a tab of the points
 * shop window), `send` (the Send window on Points), or `hint` (a place on the
 * site, no button: a Story's menu, a video's encoding badge).
 */

const LIVE = '/live';

export function buildSpendRows(t, { balance = 0, boostMin, promote, transfers = false, shop } = {}) {
  const n = (v) => formatNumber(v);
  const rows = [];
  const items = shop?.items || {};
  const on = (id) => items[id]?.enabled === true;
  const add = (group, key, cost, rate, where) => {
    const missing = Math.max(0, cost - balance);
    rows.push({
      group, key, label: t(key.startsWith('shop:') ? `shop.items.${key.slice(5)}.row` : `wallet.points.spend.${key}`), rate, cost, missing,
      missingText: missing > 0 ? t('wallet.points.spend.needMore', { n: n(missing) }) : null,
      ...where,
    });
  };
  const from = (v) => t('wallet.points.spend.from', { n: n(v) });
  const fixed = (v) => n(v);
  const shopRow = (group, id, where, rate) => {
    if (!on(id)) return;
    const cost = items[id].price ?? items[id].min ?? 1;
    add(group, `shop:${id}`, cost, rate ?? (items[id].price ? fixed(items[id].price) : from(cost)), where);
  };

  // In live streams.
  if (boostMin > 0) add('live', 'boost', boostMin, from(boostMin), { to: LIVE, action: t('wallet.points.spend.findLive') });
  add('live', 'predict', 1, t('wallet.points.spend.anyAmount'), { to: LIVE, action: t('wallet.points.spend.findLive') });
  const live = { to: LIVE, action: t('wallet.points.spend.findLive') };
  for (const id of ['highlight', 'readaloud', 'suggestpoll', 'bounty', 'stickers']) shopRow('live', id, live);
  if (on('reward')) add('live', 'shop:reward', items.reward.min ?? 1, t('shop.items.reward.rate'), live);

  // Your channel and your uploads.
  if (promote?.per24h > 0) {
    add('channel', 'promote', promote.per24h, t('wallet.points.rate.perDay', { n: n(promote.per24h) }), { to: '/profile', action: t('wallet.points.spend.pickVideo') });
  }
  shopRow('channel', 'spotlight', { shop: 'spotlight', action: t('shop.bid') });
  shopRow('channel', 'publishslot', { shop: 'creator', action: t('shop.open') });
  shopRow('channel', 'minutes', { shop: 'creator', action: t('shop.open') });
  shopRow('channel', 'audiolong', { shop: 'creator', action: t('shop.open') });
  shopRow('channel', 'story48', { hint: t('shop.items.story48.where') });
  shopRow('channel', 'encode', { hint: t('shop.items.encode.where') });
  if (on('adcredit')) add('channel', 'shop:adcredit', items.adcredit.perHbd, t('shop.items.adcredit.rate', { n: n(items.adcredit.perHbd) }), { hint: t('shop.items.adcredit.where') });

  // You and others.
  shopRow('you', 'proday', { shop: 'pro', action: t('shop.open') });
  if (on('cosmetic')) {
    const prices = Object.values(items.cosmetic.items || shop?.cosmetics || {}).map((c) => c.price).filter((v) => v > 0);
    const low = prices.length ? Math.min(...prices) : 1;
    add('you', 'shop:cosmetic', low, from(low), { shop: 'style', action: t('shop.open') });
  }
  shopRow('you', 'streakfreeze', { shop: 'streak', action: t('shop.open') });
  shopRow('you', 'storyfreeze', { shop: 'streak', action: t('shop.open') });
  shopRow('you', 'premierefront', { hint: t('shop.items.premierefront.where') });
  shopRow('you', 'request', { shop: 'request', action: t('shop.open') });
  if (transfers) {
    add('you', 'send', 1, t('wallet.points.spend.anyAmount'), { send: true, action: t('wallet.points.spend.sendNow') });
    add('you', 'tip', 1, t('wallet.points.spend.anyAmount'), { to: '/', action: t('wallet.points.spend.findVideo') });
  }
  return rows;
}

export const SPEND_GROUPS = ['live', 'channel', 'you'];
