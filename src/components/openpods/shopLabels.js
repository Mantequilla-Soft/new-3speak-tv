import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

// The SDK's points shop text in the live room (ShopLabels in
// @snapie/hangouts-react: the "Use points" menu and its dialogs, the host's
// suggested polls, rewards and bounties, read-aloud and bought stream time),
// translated as liveShop.<key>. Same scheme as liveLabels.js: a missing key
// falls back to the SDK's English, placeholders are SINGLE braces, `{points}`.
// A plain string, split: quoted single words would read as icon names to
// scripts/icons/scan.mjs.
export const SHOP_LABEL_KEYS = (
  'usePoints menuTitle balance pointsPrice itemHighlight itemHighlightHint itemReadAloud itemReadAloudHint '
  + 'itemSuggestPoll itemSuggestPollHint itemReward itemRewardHint itemBounty itemBountyHint itemStickers '
  + 'itemStickersHint stickersOwned unavailable messagePlaceholder questionPlaceholder optionPlaceholder '
  + 'addOption removeOption rewardInputPlaceholder noRewards rewardCostTag rewardAsksText bountyOpen bountyNew '
  + 'bountyTextPlaceholder bountyAmount bountyMin bountyBackers buy buying confirming back close done '
  + 'successHighlight successReadAloud successSuggestPoll successReward successBounty successStickers '
  + 'errSignIn errText errQuestion errAmount errBalance errFailed tabRewards tabBounties suggestionsTitle '
  + 'suggestionsEmpty suggestionFrom suggestionTimer suggestionRun suggestionDecline rewardsIntro queueTitle '
  + 'queueEmpty queueLine queueDone queueRefund rewardsTitle rewardName rewardNamePlaceholder rewardCost '
  + 'rewardPrompt rewardEnabled rewardRemove rewardAdd rewardsMax rewardsSave rewardsSaved saving '
  + 'errRewardName errRewardCost bountiesIntro bountiesEmpty bountyBy bountyDone bountyDecline loading '
  + 'readAloudTitle readAloudAlert readAloudSpeech readAloudToggle readAloudHint readAloudLocalOnly '
  + 'buyMinutes buyMinutesBusy minutesAdded memberDiscount'
).split(' ');

/** The ShopLabels object for `t`, keys whose text is missing left out. */
export function shopLabelsFrom(t) {
  const out = {};
  for (const k of SHOP_LABEL_KEYS) {
    const key = `liveShop.${k}`;
    const v = t(key);
    if (typeof v === 'string' && v && v !== key) out[k] = v;
  }
  return out;
}

/** The translated ShopLabels for the site language, re-read on a switch. */
export function useShopLabels() {
  const { t, i18n } = useTranslation();
  const lang = i18n.resolvedLanguage || i18n.language;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => shopLabelsFrom(t), [t, lang]);
}
