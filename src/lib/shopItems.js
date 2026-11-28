/**
 * The points shop's items as the site shows them (hangouts GET /points/shop
 * prices them and says which are on): an icon, and where in the wallet's
 * "What you can do with your points" list they sit.
 */
export const SHOP_ICON = {
  highlight: 'push_pin',
  readaloud: 'record_voice_over',
  suggestpoll: 'ballot',
  reward: 'redeem',
  bounty: 'flag',
  stickers: 'add_reaction',
  minutes: 'more_time',
  cosmetic: 'palette',
  proday: 'workspace_premium',
  audiolong: 'graphic_eq',
  streakfreeze: 'ac_unit',
  storyfreeze: 'ac_unit',
  request: 'request_quote',
  spotlight: 'star',
  publishslot: 'publish',
  story48: 'history_toggle_off',
  premierefront: 'event_seat',
  encode: 'bolt',
  adcredit: 'ads_click',
};

/** 'shop:<item>:<what>', the ref of a shop spend or its refund: { item, what }, else null. */
export function shopRefOf(ref) {
  const m = /^shop:([a-z0-9]+):(.*)$/.exec(String(ref || ''));
  return m ? { item: m[1], what: m[2] } : null;
}
