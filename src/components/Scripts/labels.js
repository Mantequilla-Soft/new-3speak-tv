/** The words for Scripts' enums, in the reader's language (locales/<lang>/scripts.json). */
export const stageName = (t, s) => t(`scripts.stages.${s || 'idea'}`);
export const kindName = (t, k) => t(`scripts.kinds.${k || 'video'}`);
export const blockKindName = (t, k) => t(`scripts.blockKinds.${k || 'section'}`);
export const sizeName = (t, v) => (v ? t(`scripts.shots.sizes.${v}`) : '');
export const angleName = (t, v) => (v ? t(`scripts.shots.angles.${v}`) : '');
export const moveName = (t, v) => (v ? t(`scripts.shots.moves.${v}`) : '');
export const roleName = (t, r) => t(`scripts.roles.${r || 'view'}`);

/** A block's name in lists: its title, else its kind and number. */
export function blockLabel(t, blocks, id) {
  const i = (blocks || []).findIndex((b) => b.id === id);
  if (i < 0) return '';
  const b = blocks[i];
  return String(b.title || '').trim() || t('scripts.script.blockN', { kind: blockKindName(t, b.kind), n: i + 1 });
}

/** The colour label's token: only the accent and cyan exist in the 3Speak palette. */
export const colorClass = (c) => (c === 'red' ? 'is-accent' : c ? 'is-cyan' : '');
