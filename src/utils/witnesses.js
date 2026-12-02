// Shared by the witness page (page/Witnesses) and the app-wide witness vote
// prompt (components/WitnessVotePrompt), kept here so the prompt does not pull
// the whole page into the main bundle.

// Hive allows 30 witness votes per account.
export const MAX_WITNESS_VOTES = 30;
// The key a witness sets to switch itself off.
const NULL_KEY = 'STM1111111111111111111111111111111114T1Anm';
// No block for 30 days (3 s blocks) counts as inactive, even with a key set.
const STALE_BLOCKS = 30 * 24 * 60 * 20;

/** Inactive = switched off (null signing key) or no block in 30 days. */
export function isInactiveWitness(w, headBlock) {
  if (!w) return true;
  if (!w.signing_key || w.signing_key === NULL_KEY) return true;
  if (!w.last_confirmed_block_num) return true;
  return headBlock - w.last_confirmed_block_num > STALE_BLOCKS;
}
