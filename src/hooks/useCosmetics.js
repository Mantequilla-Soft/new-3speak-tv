import { useEffect, useState } from 'react';
import { COSMETICS_CHANGED, COSMETIC_LOOK, fetchCosmetics, fetchWornRoster, wornLook } from '../lib/cosmetics';
import { pointsApiBase } from '../utils/pointsApi';

/** What `account` wears from the points shop, as a look: { color?, emoji?, frame? } ({} until known). */
export function useCosmeticLook(account) {
  const [look, setLook] = useState({});
  useEffect(() => {
    let gone = false;
    let asked = 0;
    const read = () => {
      const n = (asked += 1);
      fetchCosmetics(account, pointsApiBase()).then((v) => { if (!gone && n === asked) setLook(wornLook(v)); });
    };
    setLook({});
    read();
    // Worn something else (the shop): read it again at once.
    const onChange = (e) => { if (e?.detail === String(account || '').toLowerCase()) read(); };
    window.addEventListener(COSMETICS_CHANGED, onChange);
    return () => { gone = true; window.removeEventListener(COSMETICS_CHANGED, onChange); };
  }, [account]);
  return look;
}

/**
 * The badge `username` wears, as { id, emoji }, or null: from the site-wide
 * roster (lib/cosmetics.js fetchWornRoster), so a page full of avatars costs
 * one read. Updates when an account wears something else.
 */
export function useWornBadge(username) {
  const key = String(username || '').toLowerCase();
  const [badge, setBadge] = useState(null);
  useEffect(() => {
    if (!key) { setBadge(null); return undefined; }
    let gone = false;
    const read = () => fetchWornRoster(pointsApiBase()).then((worn) => {
      if (gone) return;
      const id = worn?.[key]?.badge;
      const emoji = id && COSMETIC_LOOK[id]?.emoji;
      setBadge(emoji ? { id, emoji } : null);
    });
    read();
    const onChange = () => read();
    window.addEventListener(COSMETICS_CHANGED, onChange);
    return () => { gone = true; window.removeEventListener(COSMETICS_CHANGED, onChange); };
  }, [key]);
  return badge;
}

/**
 * The frame `username` wears (COSMETIC_LOOK's `frame`, e.g. 'gold' for the
 * cosmetics.scss class `avatar-frame is-gold`), or null: from the same
 * site-wide roster as useWornBadge, so a list of authors costs no extra read.
 */
export function useWornFrame(username) {
  const key = String(username || '').toLowerCase();
  const [frame, setFrame] = useState(null);
  useEffect(() => {
    if (!key) { setFrame(null); return undefined; }
    let gone = false;
    const read = () => fetchWornRoster(pointsApiBase()).then((worn) => {
      if (gone) return;
      const id = worn?.[key]?.frame;
      setFrame((id && COSMETIC_LOOK[id]?.frame) || null);
    });
    read();
    const onChange = () => read();
    window.addEventListener(COSMETICS_CHANGED, onChange);
    return () => { gone = true; window.removeEventListener(COSMETICS_CHANGED, onChange); };
  }, [key]);
  return frame;
}
