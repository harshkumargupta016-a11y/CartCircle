import { CATALOG_ITEMS, type CatalogItem } from "@/config/catalog";

export interface GapFillerSuggestion {
  items: Array<{ item: CatalogItem; qty: number }>;
  totalPaise: number;
  overspendPaise: number;
}

/**
 * Simple bounded knapsack over eligible everyday catalog staples to suggest the
 * cheapest useful add-on bundle that crosses `shortfallPaise`.
 */
export function suggestGapFiller(
  shortfallPaise: number,
  catalog: CatalogItem[] = CATALOG_ITEMS
): GapFillerSuggestion | null {
  if (shortfallPaise <= 0) return null;

  const eligible = catalog
    .filter((i) => !i.restricted && i.gapFillerEligible && i.pricePaise > 0)
    .sort((a, b) => a.pricePaise - b.pricePaise);

  if (eligible.length === 0) return null;

  // Allow up to 1 of each item (or 2 of the cheapest staple), max 3 items total in bundle
  type State = {
    total: number;
    picks: Array<{ item: CatalogItem; qty: number }>;
  };

  let best: State | null = null;

  const isBetter = (cand: State, currentBest: State | null): boolean => {
    if (!currentBest) return true;
    if (cand.total !== currentBest.total) return cand.total < currentBest.total;
    const candCount = cand.picks.reduce((s, p) => s + p.qty, 0);
    const bestCount = currentBest.picks.reduce((s, p) => s + p.qty, 0);
    return candCount < bestCount;
  };

  // 1-item exact search
  for (const a of eligible) {
    if (a.pricePaise >= shortfallPaise) {
      const s: State = { total: a.pricePaise, picks: [{ item: a, qty: 1 }] };
      if (isBetter(s, best)) best = s;
    }
  }

  // 2-item combinations (including qty 2 of same item)
  for (let i = 0; i < eligible.length; i++) {
    for (let j = i; j < eligible.length; j++) {
      const a = eligible[i];
      const b = eligible[j];
      const total = a.pricePaise + b.pricePaise;
      if (total < shortfallPaise) continue;
      if (best && total > best.total) continue;
      const picks =
        i === j
          ? [{ item: a, qty: 2 }]
          : [
              { item: a, qty: 1 },
              { item: b, qty: 1 },
            ];
      const s: State = { total, picks };
      if (isBetter(s, best)) best = s;
    }
  }

  // 3-item combinations if shortfall is larger than any 2-item bundle or to minimize overspend
  if (!best || best.total - shortfallPaise > 1000) {
    const top = eligible.slice(0, 10);
    for (let i = 0; i < top.length; i++) {
      for (let j = i; j < top.length; j++) {
        for (let k = j; k < top.length; k++) {
          const total = top[i].pricePaise + top[j].pricePaise + top[k].pricePaise;
          if (total < shortfallPaise) continue;
          if (best && total >= best.total) continue;
          const map = new Map<string, { item: CatalogItem; qty: number }>();
          for (const idx of [i, j, k]) {
            const it = top[idx];
            const prev = map.get(it.id);
            map.set(it.id, { item: it, qty: (prev?.qty ?? 0) + 1 });
          }
          const s: State = { total, picks: Array.from(map.values()) };
          if (isBetter(s, best)) best = s;
        }
      }
    }
  }

  if (!best) return null;

  return {
    items: best.picks,
    totalPaise: best.total,
    overspendPaise: best.total - shortfallPaise,
  };
}

