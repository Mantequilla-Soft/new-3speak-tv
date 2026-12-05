/**
 * The payout terms of a video reaction (the review popup, ReactionPostModal):
 * the same rules as every other embed upload (context/EmbedUploadContext.jsx
 * publishToEmbed). The 10% threespeakfund and 1% encoder.pay shares are put
 * back at their minimum whatever the list says (utils/beneficiaries.js), the
 * list goes onto Hive sorted by account, a declined payout is a 0 HBD maximum
 * and "100% power up" is percent_hbd 0.
 */
import { enforceLockedBeneficiaries, getLockedBeneficiaries } from '../../utils/beneficiaries';

export const REWARD_CHOICES = ['default', 'powerup', 'decline'];

/** The beneficiary list a reaction starts with: the locked shares only. */
export function startBeneficiaries({ isPremium, username }) {
  const list = getLockedBeneficiaries({ isPremium, includeEncoder: true, username });
  const used = list.reduce((sum, b) => sum + b.percent, 0);
  return { list, remaining: Math.max(0, 100 - used) };
}

/** `beneficiaries`: the modal's list [{ account, percent }] or its JSON string [{ account, weight }]. */
export function reactionCommentOptions({ author, permlink, beneficiaries, isPremium, reward = 'default' }) {
  let chosen = beneficiaries;
  if (typeof chosen === 'string') {
    try { chosen = JSON.parse(chosen); } catch { chosen = []; }
  }
  const beneMap = new Map();
  for (const b of Array.isArray(chosen) ? chosen : []) {
    if (!b?.account) continue;
    const weight = Number.isFinite(b.weight) ? b.weight : Math.round((Number(b.percent) || 0) * 100);
    if (weight > 0) beneMap.set(b.account, Math.max(beneMap.get(b.account) || 0, weight));
  }
  enforceLockedBeneficiaries(beneMap, { isPremium, includeEncoder: true, username: author });
  const list = [...beneMap.entries()]
    .map(([account, weight]) => ({ account, weight }))
    .sort((a, b) => a.account.localeCompare(b.account));
  return {
    author,
    permlink,
    max_accepted_payout: reward === 'decline' ? '0.000 HBD' : '1000000.000 HBD',
    percent_hbd: reward === 'powerup' ? 0 : 10000,
    allow_votes: true,
    allow_curation_rewards: true,
    // Hive refuses an empty beneficiaries entry; the broadcaster wants an array.
    extensions: list.length ? [[0, { beneficiaries: list }]] : [],
  };
}
