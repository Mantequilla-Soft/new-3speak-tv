/**
 * What a points shop item costs this buyer (owner 2026-12-20): 3Speak Pro
 * members get badges and frames cheaper. The checker's catalog names that price
 * as `proPrice` on the item (and `proDiscountPct` on the catalog) and charges it
 * to a Pro buyer by itself; the buy request is the same. An item without a
 * usable `proPrice` (none, not a whole number, not below the price) costs
 * everyone its `price`, as before.
 *
 * Resolves { regular, pro, pay, discounted }: `pro` is the Pro price or null,
 * `pay` what this buyer pays (`isPro === true` only: a status still loading is
 * not Pro), `discounted` when that is the Pro price.
 */
export function shopPriceFor(entry, isPro) {
  const regular = Number(entry?.price) || 0;
  const raw = entry?.proPrice;
  const pro = Number.isInteger(raw) && raw >= 0 && raw < regular ? raw : null;
  const discounted = isPro === true && pro != null;
  return { regular, pro, pay: discounted ? pro : regular, discounted };
}

/**
 * One price for a group of items: { regular, pro } when they all share it
 * (`pro` null unless every item has the same Pro price), else null.
 */
export function groupPrice(entries) {
  const list = (entries || []).map((e) => shopPriceFor(e, false));
  if (!list.length) return null;
  const regular = new Set(list.map((p) => p.regular));
  if (regular.size !== 1) return null;
  const pro = new Set(list.map((p) => p.pro));
  return { regular: list[0].regular, pro: pro.size === 1 ? list[0].pro : null };
}
