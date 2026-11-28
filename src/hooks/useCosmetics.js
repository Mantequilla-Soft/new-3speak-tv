import { useEffect, useState } from 'react';
import { fetchCosmetics, wornLook } from '../lib/cosmetics';
import { pointsApiBase } from '../utils/pointsApi';

/** What `account` wears from the points shop, as a look: { color?, emoji?, frame?, theme? } ({} until known). */
export function useCosmeticLook(account) {
  const [look, setLook] = useState({});
  useEffect(() => {
    let gone = false;
    setLook({});
    fetchCosmetics(account, pointsApiBase()).then((v) => { if (!gone) setLook(wornLook(v)); });
    return () => { gone = true; };
  }, [account]);
  return look;
}
